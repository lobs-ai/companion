import type { ReactNode } from "react";

type Tone =
  | "neutral"
  | "indigo"
  | "emerald"
  | "amber"
  | "rose"
  | "slate"
  | "violet";

const toneClass: Record<Tone, string> = {
  neutral: "bg-white/5 text-[#94A3B8] border-white/10",
  indigo: "bg-[#6366F1]/15 text-[#A5B4FC] border-[#6366F1]/30",
  emerald: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  amber: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  rose: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  slate: "bg-slate-500/15 text-slate-300 border-slate-500/30",
  violet: "bg-violet-500/15 text-violet-300 border-violet-500/30",
};

interface Props {
  tone?: Tone;
  dot?: boolean;
  pulse?: boolean;
  children: ReactNode;
  className?: string;
}

export function Pill({ tone = "neutral", dot = false, pulse = false, children, className = "" }: Props) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11.5px] font-medium rounded-full border ${toneClass[tone]} ${className}`}
    >
      {dot && (
        <span className="relative inline-flex">
          <span
            className={`inline-block w-1.5 h-1.5 rounded-full ${pulse ? "animate-pulse" : ""}`}
            style={{ background: "currentColor" }}
          />
          {pulse && (
            <span
              className="absolute inset-0 inline-block w-1.5 h-1.5 rounded-full animate-ping opacity-60"
              style={{ background: "currentColor" }}
            />
          )}
        </span>
      )}
      {children}
    </span>
  );
}
