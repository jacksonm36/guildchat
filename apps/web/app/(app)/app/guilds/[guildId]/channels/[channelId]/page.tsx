import { redirect } from "next/navigation";
import { DiscordShell } from "@/components/discord/discord-shell";
import { serialize } from "@/lib/api";
import { getSession } from "@/lib/session";
import { getChannelContext, listUserGuilds } from "@repo/server";

type Props = {
  params: Promise<{ guildId: string; channelId: string }>;
};

export default async function ChannelPage({ params }: Props) {
  const session = await getSession();
  if (!session?.user?.id) redirect("/login");

  const { guildId, channelId } = await params;

  const [guilds, context] = await Promise.all([
    listUserGuilds(session.user.id),
    getChannelContext(session.user.id, guildId, channelId),
  ]);

  return (
    <DiscordShell
      guilds={serialize(guilds)}
      activeGuildId={guildId}
      activeChannelId={channelId}
      initialMessages={serialize(context.messages)}
      sessionUser={{
        id: session.user.id,
        name: session.user.name,
        isAdmin: session.user.isAdmin,
      }}
    />
  );
}
