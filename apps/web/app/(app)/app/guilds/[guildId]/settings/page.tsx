import { redirect } from "next/navigation";
import { GuildSettingsPanel } from "@/components/discord/guild-settings-panel";
import { getSession } from "@/lib/session";
import { getGuildForUser } from "@repo/server";

type Props = {
  params: Promise<{ guildId: string }>;
};

export default async function GuildSettingsPage({ params }: Props) {
  const session = await getSession();
  if (!session?.user?.id) redirect("/login");

  const { guildId } = await params;
  const guild = await getGuildForUser(session.user.id, guildId);

  return <GuildSettingsPanel guildId={guild.id} guildName={guild.name} />;
}
