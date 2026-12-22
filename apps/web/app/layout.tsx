import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource/sora/400.css";
import "@fontsource/sora/600.css";
import "@fontsource/sora/700.css";
import "@fontsource/sora/800.css";
import "./globals.css";
import { AuthProvider } from "@/components/providers/auth-provider";
import { LiveProvider } from "@/components/providers/live-provider";
import { TopBar } from "@/components/layout/top-bar";
import { BottomNav } from "@/components/layout/bottom-nav";
import { OfflineBanner } from "@/components/layout/offline-banner";
import { ServiceWorkerRegistrar } from "@/components/layout/service-worker-registrar";

export const metadata: Metadata = {
  title: "Krikbuzz Live — Cricket Match Centre",
  description:
    "Live cricket scores, ball-by-ball AI commentary, over predictions, fan chat and an AI match assistant for the always-live Krikbuzz demo match.",
  manifest: "/manifest.webmanifest",
  applicationName: "Krikbuzz Live",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#05080f",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">
        <AuthProvider>
          <LiveProvider>
            <a
              href="#main"
              className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-field-500 focus:px-4 focus:py-2 focus:text-ink-950"
            >
              Skip to content
            </a>
            <TopBar />
            <OfflineBanner />
            <main id="main" className="mx-auto w-full max-w-3xl px-4 pb-28 pt-5 md:max-w-5xl md:pb-14">
              {children}
            </main>
            <BottomNav />
            <ServiceWorkerRegistrar />
          </LiveProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
