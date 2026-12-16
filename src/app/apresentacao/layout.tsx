import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "FRdoc — Apresentação Interativa",
  description:
    "Ecossistema Clínico para Endocrinologia — demonstração ao vivo do FRdoc Plus e FRdoc Plataforma.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
      "max-snippet": 0,
    },
  },
};

export default function PresentationLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="min-h-screen bg-[#040A16] text-slate-100">{children}</div>
  );
}
