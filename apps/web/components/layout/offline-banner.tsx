"use client";

import { useEffect, useState } from "react";
import { CloudOff } from "lucide-react";
import { useLive } from "@/components/providers/live-provider";
import { Alert } from "@/components/ui/alert";

export function OfflineBanner() {
  const { status, lastBallAt } = useLive();
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const stale = status === "offline" || offline || (lastBallAt !== null && Date.now() - lastBallAt > 30000);
  if (!stale) {
    return null;
  }

  return (
    <div className="sticky top-16 z-30 md:top-[68px]">
      <Alert tone="warning" className="mx-4 border-dashed md:mx-0">
        <CloudOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          {offline
            ? "You are offline. The scorecard below may be stale, no live updates right now."
            : "Live stream interrupted, reconnecting. The scorecard may lag a few seconds behind."}
        </span>
      </Alert>
    </div>
  );
}
