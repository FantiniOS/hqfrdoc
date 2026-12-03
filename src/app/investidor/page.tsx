import type { Metadata } from "next";
import { InvestorPortalClient } from "@/components/InvestorPortalClient";
import { requireInvestorPageSession } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Portal do Investidor — FRdoc",
  description:
    "Portal executivo confidencial de transparência, aportes e prestação de contas do FRdoc.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default async function InvestorPortalPage() {
  const session = await requireInvestorPageSession();
  return <InvestorPortalClient initialInvestorName={session.name} />;
}
