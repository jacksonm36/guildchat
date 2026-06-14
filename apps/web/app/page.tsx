import Link from "next/link";

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#5865f2] px-6 text-center text-white">
      <div className="max-w-2xl">
        <h1 className="text-5xl font-black tracking-tight sm:text-6xl">GuildChat</h1>
        <p className="mt-4 text-lg text-white/90 sm:text-xl">
          Your place to talk. Create servers, manage roles, chat in channels — all
          self-hosted.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
          <Link
            href="/register"
            className="rounded-full bg-white px-8 py-3 text-sm font-semibold text-[#5865f2] hover:bg-white/90"
          >
            Get started
          </Link>
          <Link
            href="/login"
            className="rounded-full border-2 border-white/80 px-8 py-3 text-sm font-semibold text-white hover:bg-white/10"
          >
            Open GuildChat
          </Link>
        </div>
      </div>
    </main>
  );
}
