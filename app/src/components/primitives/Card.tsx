import type { HTMLAttributes, ReactNode } from "react";

interface Props extends HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  padded?: boolean;
  children: ReactNode;
}

export function Card({
  interactive = false,
  padded = true,
  className = "",
  children,
  ...rest
}: Props) {
  return (
    <div
      {...rest}
      className={`rounded-[12px] bg-white/[0.035] border border-white/[0.08] backdrop-blur-xl ${
        padded ? "p-6" : ""
      } ${
        interactive
          ? "transition-all duration-200 hover:bg-white/[0.06] hover:border-white/[0.12] cursor-pointer"
          : ""
      } ${className}`}
    >
      {children}
    </div>
  );
}
