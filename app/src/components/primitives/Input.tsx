import type { InputHTMLAttributes, TextareaHTMLAttributes } from "react";

export function Input({ className = "", ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...rest}
      className={`w-full h-10 px-3.5 text-[13.5px] bg-white/5 border border-white/10 rounded-[9px] text-[#F1F5F9] placeholder-[#475569] outline-none transition-colors focus:border-[#6366F1]/60 focus:bg-white/[0.07] ${className}`}
    />
  );
}

export function TextArea({ className = "", ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...rest}
      className={`w-full px-3.5 py-3 text-[13.5px] bg-white/5 border border-white/10 rounded-[9px] text-[#F1F5F9] placeholder-[#475569] outline-none transition-colors resize-none focus:border-[#6366F1]/60 focus:bg-white/[0.07] ${className}`}
    />
  );
}
