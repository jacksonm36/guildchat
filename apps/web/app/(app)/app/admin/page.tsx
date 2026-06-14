import { redirect } from "next/navigation";
import { AdminPanel } from "@/components/discord/admin-panel";
import { getSession } from "@/lib/session";

export default async function AdminPage() {
  const session = await getSession();
  if (!session?.user?.id) redirect("/login");
  if (!session.user.isAdmin) redirect("/app");

  return <AdminPanel />;
}
