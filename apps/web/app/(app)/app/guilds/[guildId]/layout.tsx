import { GuildVoiceProviders } from "@/components/discord/guild-voice-providers";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function GuildLayout({ children }: { children: React.ReactNode }) {
  return <GuildVoiceProviders>{children}</GuildVoiceProviders>;
}
