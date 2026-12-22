"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessageCircle, Mic2, Radio, Sparkles, Trophy } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/", label: "Match", icon: Radio },
  { href: "/predict", label: "Predict", icon: Sparkles },
  { href: "/leaderboard", label: "Board", icon: Trophy },
  { href: "/chat", label: "Chat", icon: MessageCircle },
  { href: "/ask", label: "Ask", icon: Mic2 },
] as const;

export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Primary"
      className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-ink-800/80 bg-ink-950/92 backdrop-blur-md md:hidden"
    >
      <div className="mx-auto grid max-w-3xl grid-cols-5">
        {ITEMS.map((item) => {
          const active = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-[56px] flex-col items-center justify-center gap-1 whitespace-nowrap px-1 pb-1 pt-2 text-[10px] font-bold uppercase tracking-normal transition-colors",
                active ? "text-field-400" : "text-mist-500",
              )}
            >
              <span
                className={cn(
                  "flex h-8 w-12 items-center justify-center rounded-full transition-colors",
                  active && "bg-field-500/15",
                )}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2.4 : 1.9} aria-hidden="true" />
              </span>
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
