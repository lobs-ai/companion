import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "success";
type Size = "sm" | "md" | "lg";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  leading?: ReactNode;
  trailing?: ReactNode;
}

const variantClass: Record<Variant, string> = {
  primary:
    "bg-[#6366F1] hover:bg-[#7C7FF5] text-white border border-[#6366F1]/50 shadow-[0_0_0_1px_rgba(99,102,241,0.3)]",
  secondary:
    "bg-white/5 hover:bg-white/10 text-[#F1F5F9] border border-white/10",
  ghost:
    "bg-transparent hover:bg-white/5 text-[#F1F5F9] border border-transparent",
  danger:
    "bg-rose-500/90 hover:bg-rose-500 text-white border border-rose-400/40",
  success:
    "bg-emerald-500/90 hover:bg-emerald-500 text-white border border-emerald-400/40",
};

const sizeClass: Record<Size, string> = {
  sm: "h-8 px-3 text-[12px] rounded-[7px] gap-1.5",
  md: "h-10 px-4 text-[13.5px] rounded-[9px] gap-2",
  lg: "h-12 px-6 text-[14.5px] rounded-[10px] gap-2",
};

export function Button({
  variant = "secondary",
  size = "md",
  leading,
  trailing,
  className = "",
  children,
  ...rest
}: Props) {
  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center font-medium transition-all duration-150 active:scale-[0.97] disabled:opacity-40 disabled:pointer-events-none ${variantClass[variant]} ${sizeClass[size]} ${className}`}
    >
      {leading}
      {children}
      {trailing}
    </button>
  );
}
