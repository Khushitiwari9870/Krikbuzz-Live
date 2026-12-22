import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide",
  {
    variants: {
      tone: {
        neutral: "border-ink-600 bg-ink-800 text-mist-400",
        live: "border-field-500/40 bg-field-500/15 text-field-400",
        gold: "border-gold-400/40 bg-gold-400/15 text-gold-400",
        danger: "border-flare-500/40 bg-flare-500/15 text-flare-500",
        outline: "border-ink-500 bg-transparent text-mist-500",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
