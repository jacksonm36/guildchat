import { redirect } from "next/navigation";
import { WelcomeScreen } from "@/components/discord/welcome-screen";
import { getSession } from "@/lib/session";
import { listUserGuilds } from "@repo/server";

export default async function AppHomePage() {
  const session = await getSession();
  if (!session?.user?.id) redirect("/login");

  const guilds = await listUserGuilds(session.user.id);

  if (guilds.length > 0) {
    const guild = guilds[0];
    const channel =
      guild.channels.find((entry) => entry.type === "text") ?? guild.channels[0];
    if (channel) {
      redirect(`/app/guilds/${guild.id}/channels/${channel.id}`);
    }
  }

  return <WelcomeScreen isAdmin={session.user.isAdmin ?? false} />;
}
