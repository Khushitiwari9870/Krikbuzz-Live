"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Crown, Medal, Trophy } from "lucide-react";
import type { LeaderboardEntryPayload } from "@krikbuzz/shared";
import { api } from "@/lib/api";
import { useLive } from "@/components/providers/live-provider";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function LeaderboardView() {
  const [entries, setEntries] = useState<LeaderboardEntryPayload[] | null>(null);
  const [loading, setLoading] = useState(true);
  const { overCompletedAt, scoreboard } = useLive();

  const refresh = useCallback(async () => {
    const result = await api.leaderboard().catch(() => null);
    if (result) {
      setEntries(result.leaderboard);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 20000);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (overCompletedAt > 0) {
      void refresh();
    }
  }, [overCompletedAt, refresh, scoreboard]);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Prediction leaderboard</CardTitle>
            <CardDescription>Points settle after every completed over.</CardDescription>
          </div>
          <Badge tone="gold">
            <Trophy className="h-3 w-3" aria-hidden="true" />
            Live match
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, index) => (
              <Skeleton key={index} className="h-14 w-full" />
            ))}
          </div>
        ) : !entries || entries.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-center">
            <Crown className="h-8 w-8 text-gold-400/60" aria-hidden="true" />
            <p className="text-sm font-semibold text-frost-100">No settled predictions yet</p>
            <p className="max-w-64 text-xs text-mist-500">
              Be the first fan to predict an over and your name could own this board.
            </p>
          </div>
        ) : (
          <ol className="space-y-2">
            {entries.map((entry) => (
              <li
                key={entry.userId}
                className={cn(
                  "flex items-center gap-3 rounded-xl border px-3.5 py-3",
                  entry.rank === 1 && "border-gold-400/50 bg-gold-400/10",
                  entry.rank === 2 && "border-mist-300/30 bg-ink-700/70",
                  entry.rank === 3 && "border-[#c47a3d]/40 bg-[#c47a3d]/10",
                  entry.rank > 3 && "border-ink-700 bg-ink-800/60",
                )}
              >
                <span
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold",
                    entry.rank === 1 && "bg-gold-400 text-ink-950",
                    entry.rank === 2 && "bg-mist-300 text-ink-950",
                    entry.rank === 3 && "bg-[#c47a3d] text-white",
                    entry.rank > 3 && "bg-ink-700 text-mist-400",
                  )}
                  aria-label={`Rank ${entry.rank}`}
                >
                  {entry.rank}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-frost-100">{entry.name}</p>
                  <p className="text-[11px] text-mist-500">
                    {entry.exactCount} exact · {entry.adjacentCount} close
                  </p>
                </div>
                <span className="text-hero-score shrink-0 text-lg font-extrabold text-field-300">
                  {entry.points}
                  <span className="ml-1 text-[10px] font-bold uppercase tracking-wider text-mist-500">pts</span>
                </span>
                {entry.rank <= 3 ? (
                  <Medal
                    className={cn("h-4 w-4 shrink-0", entry.rank === 1 ? "text-gold-400" : "text-mist-400")}
                    aria-hidden="true"
                  />
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
