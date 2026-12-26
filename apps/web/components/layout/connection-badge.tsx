"use client";

import { Wifi, WifiOff, Loader2, type LucideIcon } from "lucide-react";
import { useLive } from "@/components/providers/live-provider";
import { cn } from "@/lib/utils";

const TONE = {
  live: {
    wrapper: "border-field-500/40 bg-field-500/12 text-field-400",
    label: "Live",
    icon: Wifi,
  },
  connecting: {
    wrapper: "border-gold-400/40 bg-gold-400/10 text-gold-400",
    label: "Connecting",
    icon: Loader2,
  },
  reconnecting: {
    wrapper: "border-gold-400/40 bg-gold-400/10 text-gold-400",
    label: "Reconnecting",
    icon: Loader2,
  },
  offline: {
    wrapper: "border-flare-500/40 bg-flare-500/10 text-flare-500",
    label: "Offline",
    icon: WifiOff,
  },
} as const;

export function ConnectionBadge({ className }: { className?: string }) {
  const { status, attempts } = useLive();
  const tone = TONE[status];
  const Icon: LucideIcon = tone.icon;
  const label = status === "reconnecting" && attempts > 0 ? `Reconnecting (${attempts})` : tone.label;
  return (
    <span
      aria-live="polite"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide",
        tone.wrapper,
        className,
      )}
    >
      {status === "live" ? (
        <span className="live-dot h-1.5 w-1.5 rounded-full bg-field-400" aria-hidden="true" />
      ) : (
        <Icon className={cn("h-3 w-3", status !== "offline" && "animate-spin")} aria-hidden="true" />
      )}
      <span className="hidden min-[380px]:inline">{label}</span>
    </span>
  );
}
