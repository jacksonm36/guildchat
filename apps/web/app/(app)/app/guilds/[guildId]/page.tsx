import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { getGuildForUser } from "@repo/server";

type Props = {
  params: Promise<{ guildId: string }>;
};

export default async function GuildHomePage({ params }: Props) {
  const session = await getSession();
  if (!session?.user?.id) redirect("/login");

  const { guildId } = await params;
  const guild = await getGuildForUser(session.user.id, guildId);
  const channel =
    guild.channels.find((entry) => entry.type === "text") ?? guild.channels[0];

  if (channel) {
    redirect(`/app/guilds/${guildId}/channels/${channel.id}`);
  }

  redirect("/app");
}
