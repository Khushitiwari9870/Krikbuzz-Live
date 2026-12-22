import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const alertVariants = cva("flex items-start gap-3 rounded-xl border px-4 py-3 text-sm", {
  variants: {
    tone: {
      info: "border-ink-600 bg-ink-800 text-mist-300",
      success: "border-field-500/40 bg-field-500/10 text-field-300",
      warning: "border-gold-400/40 bg-gold-400/10 text-gold-400",
      danger: "border-flare-500/40 bg-flare-500/10 text-flare-500",
    },
  },
  defaultVariants: { tone: "info" },
});

export function Alert({ className, tone, ...props }: React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>) {
  return <div role="status" className={cn(alertVariants({ tone }), className)} {...props} />;
}
