import * as React from "react";
import { cn } from "@/lib/utils";

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  hint?: string;
};

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, label, hint, id, ...props },
  ref,
) {
  const inputId = id ?? props.name;
  return (
    <label className="block">
      {label && <span className="mb-1 block text-xs text-ink-muted">{label}</span>}
      <input
        ref={ref}
        id={inputId}
        className={cn(
          "w-full rounded-sm border border-line bg-paper px-3 py-2.5 text-sm text-ink outline-none placeholder:text-ink-muted/60 focus:border-seal focus:ring-1 focus:ring-seal/20",
          className,
        )}
        {...props}
      />
      {hint && <span className="mt-1 block text-[11px] text-ink-muted">{hint}</span>}
    </label>
  );
});
