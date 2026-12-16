import { ShieldOff } from "lucide-react";

export function PresentationUnavailable({
  mode = "hub",
}: {
  mode?: "hub" | "telao";
}) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#040A16] px-5 py-12 text-slate-100">
      {/* Glow ambiental sutil */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(60% 45% at 50% 0%, rgba(37,99,235,0.22) 0%, rgba(6,182,212,0.08) 45%, rgba(4,10,22,0) 100%)",
        }}
      />

      <div className="relative z-10 w-full max-w-md rounded-3xl border border-slate-800/90 bg-slate-900/75 p-8 text-center shadow-[0_24px_80px_rgba(0,0,0,0.55)] backdrop-blur-md">
        <div className="mx-auto inline-flex items-center justify-center rounded-2xl bg-white px-5 py-2.5 shadow-md">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/frdoc-logo.png"
            alt="FRdoc"
            className="h-7 w-auto object-contain"
          />
        </div>

        <div className="mx-auto mt-7 flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-700/80 bg-slate-800/80 text-cyan-400">
          <ShieldOff className="h-5 w-5" />
        </div>

        <h1 className="mt-5 text-lg font-semibold tracking-tight text-white">
          {mode === "telao"
            ? "Telão de apresentação indisponível"
            : "Apresentação não disponível"}
        </h1>

        <p className="mt-2.5 text-sm leading-relaxed text-slate-400">
          Este link de apresentação não está ativo no momento ou não foi
          localizado. Solicite um novo link à equipe FRdoc para acessar a
          demonstração.
        </p>

        <div className="mt-7 border-t border-slate-800/90 pt-4 text-[11px] font-medium tracking-wide text-slate-500">
          FRdoc · Ecossistema Clínico para Endocrinologia
        </div>
      </div>
    </div>
  );
}
