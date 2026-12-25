"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Activity, Bell, BellOff, LogIn, LogOut, Trophy, UserRound } from "lucide-react";
import { ConnectionBadge } from "./connection-badge";
import { useAuth } from "@/components/providers/auth-provider";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function TopBar() {
  const { user, logout } = useAuth();
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [notificationsSupported, setNotificationsSupported] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      return;
    }
    setNotificationsSupported(true);
    setNotificationsEnabled(
      Notification.permission === "granted" && window.localStorage.getItem("krikbuzz-wicket-alerts") !== "off",
    );
  }, []);

  const toggleNotifications = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      return;
    }
    if (Notification.permission === "granted") {
      const disable = window.localStorage.getItem("krikbuzz-wicket-alerts") === "off";
      window.localStorage.setItem("krikbuzz-wicket-alerts", disable ? "on" : "off");
      setNotificationsEnabled(disable);
      return;
    }
    const permission = await Notification.requestPermission();
    const granted = permission === "granted";
    window.localStorage.setItem("krikbuzz-wicket-alerts", granted ? "on" : "off");
    setNotificationsEnabled(granted);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-ink-800/80 bg-ink-950/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-3xl items-center gap-3 px-4 md:h-16 md:max-w-5xl">
        <Link href="/" className="flex items-center gap-2" aria-label="Krikbuzz Live home">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-field-400 to-field-600 text-ink-950 shadow-[0_6px_18px_rgba(34,197,94,0.35)]">
            <Activity className="h-4.5 w-4.5" strokeWidth={2.5} aria-hidden="true" />
          </span>
          <span className="text-display text-[15px] font-extrabold tracking-tight text-frost-100">
            Krikbuzz <span className="text-field-400">Live</span>
          </span>
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
            <NavLink href="/" label="Match Centre" />
            <NavLink href="/predict" label="Predict" />
            <NavLink href="/leaderboard" label="Leaderboard" />
            <NavLink href="/chat" label="Chat" />
            <NavLink href="/ask" label="Ask" />
          </nav>
          <ConnectionBadge className="ml-1" />
          {notificationsSupported ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void toggleNotifications()}
              aria-label={notificationsEnabled ? "Wicket alerts on" : "Wicket alerts off"}
              title="Wicket alerts"
            >
              {notificationsEnabled ? (
                <Bell className="h-4 w-4 text-field-400" aria-hidden="true" />
              ) : (
                <BellOff className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
          ) : null}
          {user ? (
            <div className="flex items-center gap-2">
              <span className="hidden items-center gap-2 rounded-full border border-ink-600 bg-ink-800 px-3 py-1.5 text-xs font-semibold text-mist-300 sm:flex">
                <UserRound className="h-3.5 w-3.5 text-field-400" aria-hidden="true" />
                {user.name.split(" ")[0]}
              </span>
              {user.role === "ADMIN" ? (
                <Trophy className="h-4 w-4 text-gold-400" aria-label="Administrator" aria-hidden="true" />
              ) : null}
              <Button variant="ghost" size="sm" onClick={logout} aria-label="Log out">
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span className="hidden md:inline">Log out</span>
              </Button>
            </div>
          ) : (
            <Link
              href="/login"
              className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              Log in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

function NavLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="rounded-full px-3 py-1.5 text-sm font-semibold text-mist-400 transition-colors hover:bg-ink-800 hover:text-frost-100"
    >
      {label}
    </Link>
  );
}