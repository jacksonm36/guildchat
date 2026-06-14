import { JoinServerPanel } from "@/components/discord/join-server-panel";
import Link from "next/link";

export default function JoinServerPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#313338] px-6 py-10">
      <div className="w-full max-w-lg rounded-lg bg-[#2b2d31] p-8 shadow-xl">
        <Link href="/app" className="text-sm text-[#949ba4] hover:text-white">
          ← Back
        </Link>
        <div className="mt-4">
          <JoinServerPanel />
        </div>
      </div>
    </div>
  );
}
