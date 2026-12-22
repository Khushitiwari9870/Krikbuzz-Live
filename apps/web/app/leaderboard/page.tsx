"use client";

import { LeaderboardView } from "@/components/leaderboard/leaderboard-view";

export default function LeaderboardPage() {
  return (
    <div className="space-y-4">
      <header className="pt-1">
        <h1 className="text-display text-xl font-extrabold tracking-tight md:text-2xl">Leaderboard</h1>
        <p className="mt-1 text-sm text-mist-500">Top fans of the live prediction game.</p>
      </header>
      <LeaderboardView />
    </div>
  );
}
