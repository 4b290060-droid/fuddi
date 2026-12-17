import * as React from "react";
import { cn } from "@/lib/utils";

type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string;
};

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, label, id, ...props },
  ref,
) {
  const inputId = id ?? props.name;
  return (
    <label className="block">
      {label && <span className="mb-1 block text-xs text-ink-muted">{label}</span>}
      <textarea
        ref={ref}
        id={inputId}
        className={cn(
          "min-h-[72px] w-full rounded-sm border border-line bg-paper px-3 py-2.5 text-sm text-ink outline-none placeholder:text-ink-muted/60 focus:border-seal focus:ring-1 focus:ring-seal/20",
          className,
        )}
        {...props}
      />
    </label>
  );
});
