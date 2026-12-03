import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth-server";
import { HqShell } from "@/components/HqShell";

export const dynamic = "force-dynamic";

export default async function HqLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession();
  if (!session) {
    redirect("/login?expired=1");
  }
  if (session.role === "INVESTOR") {
    redirect("/investidor");
  }

  return (
    <HqShell username={session.name || session.sub} role={session.role}>
      {children}
    </HqShell>
  );
}
