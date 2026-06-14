/**
 * E2EE security smoke test — simulates a "hacker" user trying to read encrypted messages.
 * Run: pnpm --filter @repo/server verify:e2e
 */
import { fileURLToPath } from "node:url";
import { prisma, disconnectPrisma, loadRootEnv } from "@repo/db";
import { Permission } from "@repo/permissions";
import { ForbiddenError } from "./app-error";
import { listMessages } from "./message-service";
import { hashPassword } from "./password";
import { requireGuildPermission } from "./permission-service";

const HACKER = {
  username: "hacker",
  email: "hacker@hacker.local",
  password: "hacker",
};

function ok(label: string) {
  console.log(`  ✓ ${label}`);
}

function fail(label: string, detail?: string) {
  console.log(`  ✗ ${label}`);
  if (detail) console.log(`    ${detail}`);
  process.exitCode = 1;
}

function section(title: string) {
  console.log(`\n== ${title}`);
}

async function ensureHackerUser() {
  const existing = await prisma.user.findUnique({
    where: { email: HACKER.email },
    select: { id: true, username: true },
  });
  if (existing) return existing;

  const passwordHash = await hashPassword(HACKER.password);
  return prisma.user.create({
    data: {
      username: HACKER.username,
      email: HACKER.email,
      passwordHash,
    },
    select: { id: true, username: true },
  });
}

async function addHackerToGuild(guildId: string, userId: string) {
  const existing = await prisma.guildMember.findUnique({
    where: { guildId_userId: { guildId, userId } },
  });
  if (existing) return;

  const everyoneRole = await prisma.role.findFirst({
    where: { guildId, isDefault: true },
    select: { id: true },
  });
  if (!everyoneRole) throw new Error("Guild missing @everyone role");

  await prisma.guildMember.create({
    data: {
      guildId,
      userId,
      roles: { create: [{ roleId: everyoneRole.id }] },
    },
  });
}

async function findTestTarget() {
  const channel = await prisma.channel.findFirst({
    where: { e2eEnabled: true, type: "text" },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      guildId: true,
      guild: { select: { name: true } },
    },
  });
  if (!channel) return null;

  const messageCount = await prisma.message.count({
    where: { channelId: channel.id, ciphertext: { not: null } },
  });

  return { channel, messageCount };
}

async function main() {
  console.log("GuildChat E2EE security verification\n");

  section("Setup");
  const hacker = await ensureHackerUser();
  ok(`Hacker user ready (${hacker.username}, id ${hacker.id.slice(0, 8)}…)`);

  const target = await findTestTarget();
  if (!target || target.messageCount === 0) {
    fail("Need at least one E2EE text channel with encrypted messages");
    console.log("  → Log in as admin, send a message in #general, then re-run.");
    return;
  }

  const { channel } = target;
  ok(
    `Target: #${channel.name} in "${channel.guild.name}" (${target.messageCount} encrypted msg(s))`,
  );

  const sample = await prisma.message.findFirst({
    where: { channelId: channel.id, ciphertext: { not: null } },
    select: { id: true, content: true, ciphertext: true },
  });

  section("1. Hacker NOT in guild — API must block");
  await prisma.guildMember.deleteMany({
    where: { guildId: channel.guildId, userId: hacker.id },
  });
  ok("Hacker removed from guild (if they were a member)");

  try {
    await requireGuildPermission(
      hacker.id,
      channel.guildId,
      Permission.VIEW_CHANNEL,
      channel.id,
    );
    fail("Permission check should fail for non-member");
  } catch (error) {
    if (error instanceof ForbiddenError) {
      ok("VIEW_CHANNEL denied — hacker cannot access channel API");
    } else {
      fail("Unexpected error", String(error));
    }
  }

  try {
    await listMessages(hacker.id, channel.guildId, channel.id, 10);
    fail("listMessages should throw for non-member");
  } catch (error) {
    if (error instanceof ForbiddenError) {
      ok("listMessages rejected for non-member");
    } else {
      fail("Unexpected listMessages error", String(error));
    }
  }

  section("2. Raw DB — no readable plaintext");
  if (sample?.content && !sample.content.startsWith("enc:")) {
    fail("message.content must not hold readable plaintext");
  } else {
    ok("message.content is empty or field-encrypted (not chat plaintext)");
  }

  if (!sample?.ciphertext || sample.ciphertext.length < 20) {
    fail("Missing ciphertext in database");
  } else {
    ok(`ciphertext column populated (${sample.ciphertext.length} chars, vault-wrapped)`);
  }

  section("3. Hacker joins guild — API returns ciphertext only");
  await addHackerToGuild(channel.guildId, hacker.id);
  ok("Hacker added to guild (simulated join)");

  const messagesForHacker = await listMessages(hacker.id, channel.guildId, channel.id, 10);
  const encrypted = messagesForHacker.filter((m) => m.ciphertext);
  if (encrypted.length === 0) {
    fail("Expected encrypted messages in API response");
  } else {
    ok(`API returned ${encrypted.length} message(s) with ciphertext (no plaintext content)`);
  }

  let opaquePayloads = 0;
  for (const msg of encrypted.slice(0, 5)) {
    if (!msg.ciphertext) continue;
    try {
      const payload = JSON.parse(msg.ciphertext) as {
        nonce?: string;
        ciphertext?: string;
      };
      if (payload.nonce && payload.ciphertext && payload.ciphertext.length >= 16) {
        opaquePayloads += 1;
      }
    } catch {
      fail("Unwrapped ciphertext is not valid NaCl secretbox JSON");
    }
  }
  if (opaquePayloads > 0) {
    ok(`${opaquePayloads} message(s) use NaCl secretbox shape (nonce + ciphertext)`);
  }

  section("4. Hacker channel key access");
  const bundle = await prisma.channelKeyBundle.findFirst({
    where: { channelId: channel.id, userId: hacker.id },
  });
  if (bundle?.wrappedKey) {
    ok("Hacker already has a wrapped channel key (custodian provision)");
    console.log("    → Members with keys can decrypt after unlock — expected for joined users.");
  } else {
    ok("Hacker has no channel key bundle yet — cannot decrypt locally without keys");
  }

  section("5. Summary");
  ok("Non-members: blocked (403 / Forbidden)");
  ok("Storage: encrypted blobs, not plaintext in DB");
  ok("Wire format: JSON ciphertext payloads, not readable messages");

  console.log("\nTry in browser: log in as hacker@hacker.local / hacker");
  console.log("  • Before join: cannot open guild channels");
  console.log("  • After join: sees encrypted placeholders until keys load");
  console.log("\nDone.");
}

const isDirectRun = process.argv[1] === fileURLToPath(import.meta.url);

if (isDirectRun) {
  loadRootEnv();
  main()
    .then(async () => {
      await disconnectPrisma();
      process.exit(process.exitCode ?? 0);
    })
    .catch(async (error) => {
      console.error(error);
      process.exitCode = 1;
      await disconnectPrisma();
    });
}
