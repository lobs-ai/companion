import { useEffect, type ReactNode } from "react";

interface Props {
  onClose: () => void;
  children: ReactNode;
  width?: number;
  align?: "center" | "top";
}

export function Modal({ onClose, children, width = 560, align = "center" }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className={`fixed inset-0 z-50 flex ${
        align === "top" ? "items-start pt-24" : "items-center"
      } justify-center bg-black/60 backdrop-blur-sm animate-[fadeIn_150ms_ease-out]`}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ width }}
        className="max-h-[85vh] overflow-hidden rounded-[16px] border border-white/[0.09] bg-[#0F0F17]/90 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.6)] backdrop-blur-2xl"
      >
        {children}
      </div>
    </div>
  );
}
