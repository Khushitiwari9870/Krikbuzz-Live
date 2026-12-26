"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Activity, Bell, BellOff, Loader2, LogIn, LogOut, Trophy, UserRound } from "lucide-react";
import { ConnectionBadge } from "./connection-badge";
import { useAuth } from "@/components/providers/auth-provider";
import { Button, buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

type PushState = "unsupported" | "busy" | "off" | "on";

function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(normalized);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) {
    bytes[index] = raw.charCodeAt(index);
  }
  return bytes;
}

async function activePushSubscription(): Promise<PushSubscription | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    return null;
  }
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

export function TopBar() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [pushState, setPushState] = useState<PushState>("busy");
  const [pushNotice, setPushNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const subscription = await activePushSubscription().catch(() => null);
      if (cancelled) {
        return;
      }
      setPushState(subscription ? "on" : "off");
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimer.current) {
        clearTimeout(noticeTimer.current);
      }
    };
  }, []);

  const showNotice = (message: string) => {
    setPushNotice(message);
    if (noticeTimer.current) {
      clearTimeout(noticeTimer.current);
    }
    noticeTimer.current = setTimeout(() => setPushNotice(null), 4000);
  };

  const disablePush = async () => {
    const subscription = await activePushSubscription().catch(() => null);
    if (subscription) {
      await api.pushUnsubscribe(subscription.endpoint).catch(() => null);
      await subscription.unsubscribe().catch(() => null);
    }
  };

  const enablePush = async () => {
    if (!("Notification" in window)) {
      showNotice("This browser does not support notifications.");
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      showNotice("Wicket alerts are blocked in browser settings.");
      return;
    }
    const config = await api.pushConfig().catch(() => null);
    if (!config?.publicKey) {
      showNotice("Wicket alerts are not configured on the server yet.");
      return;
    }
    const registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    const subscription =
      existing ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64ToUint8Array(config.publicKey),
      }));
    const raw = subscription.toJSON();
    if (!raw.endpoint || !raw.keys?.p256dh || !raw.keys?.auth) {
      showNotice("This browser did not return a complete push subscription.");
      return;
    }
    await api.pushSubscribe({ endpoint: raw.endpoint, keys: { p256dh: raw.keys.p256dh, auth: raw.keys.auth } });
  };

  const togglePush = async () => {
    if (pushState === "unsupported" || pushState === "busy") {
      return;
    }
    if (!user) {
      router.push("/login");
      return;
    }
    const next = pushState !== "on";
    setPushState("busy");
    try {
      if (next) {
        await enablePush();
        setPushState("on");
        showNotice("Wicket alerts on. You will be pinged even when the tab is closed.");
      } else {
        await disablePush();
        setPushState("off");
        showNotice("Wicket alerts off.");
      }
    } catch {
      setPushState("off");
      showNotice("Could not change wicket alerts. Please try again.");
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-ink-800/80 bg-ink-950/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-3xl items-center gap-2 px-3 md:h-16 md:max-w-5xl md:gap-3 md:px-4">
        <Link href="/" className="flex items-center gap-2" aria-label="Krikbuzz Live home">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-field-400 to-field-600 text-ink-950 shadow-[0_6px_18px_rgba(34,197,94,0.35)]">
            <Activity className="h-4.5 w-4.5" strokeWidth={2.5} aria-hidden="true" />
          </span>
          <span className="text-display text-[13.5px] font-extrabold tracking-tight text-frost-100 min-[380px]:text-[15px]">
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
          {pushState === "unsupported" ? null : (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void togglePush()}
              disabled={pushState === "busy"}
              aria-label={pushState === "on" ? "Wicket alerts on" : "Wicket alerts off"}
              aria-pressed={pushState === "on"}
              title="Wicket push alerts"
            >
              {pushState === "busy" ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : pushState === "on" ? (
                <Bell className="h-4 w-4 text-field-400" aria-hidden="true" />
              ) : (
                <BellOff className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
          )}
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
              <LogIn className="h-4 w-4 min-[380px]:block" aria-hidden="true" />
              Log in
            </Link>
          )}
        </div>
      </div>
      {pushNotice ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute left-1/2 top-full z-50 mt-2 w-max max-w-[90vw] -translate-x-1/2 rounded-full border border-ink-700 bg-ink-900/95 px-4 py-2 text-center text-xs font-semibold text-frost-100 shadow-lg"
        >
          {pushNotice}
        </div>
      ) : null}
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
