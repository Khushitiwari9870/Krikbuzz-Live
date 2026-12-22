"use client";

import Link from "next/link";
import { ArrowRight, Sparkles, Trophy, TrendingUp } from "lucide-react";
import { ScoreHero } from "@/components/match/score-hero";
import { BallFeed } from "@/components/match/ball-feed";
import { useLive } from "@/components/providers/live-provider";
import { useAuth } from "@/components/providers/auth-provider";

export default function MatchCentrePage() {
  const { scoreboard, balls, commentary, loading, summary } = useLive();
  const { user } = useAuth();
  const upcomingOver = balls.length > 0 ? Math.max(...balls.map((ball) => ball.over)) + 1 : 1;

  return (
    <div className="space-y-4">
      <ScoreHero scoreboard={scoreboard} balls={balls} loading={loading} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Link
          href="/predict"
          className="glass-panel group flex items-center gap-3 rounded-2xl p-4 transition-colors hover:border-field-500/50"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-field-500/15 text-field-400">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-frost-100">Predict over {upcomingOver}</p>
            <p className="truncate text-xs text-mist-500">
              {user ? "Lock in your runs bucket before the over starts" : "Log in to play the prediction game"}
            </p>
          </div>
          <ArrowRight className="h-4 w-4 text-mist-500 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
        <Link
          href="/leaderboard"
          className="glass-panel group flex items-center gap-3 rounded-2xl p-4 transition-colors hover:border-gold-400/40"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gold-400/15 text-gold-400">
            <Trophy className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-frost-100">Leaderboard</p>
            <p className="truncate text-xs text-mist-500">See who is topping the prediction game</p>
          </div>
          <ArrowRight className="h-4 w-4 text-mist-500 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
      </div>
      <BallFeed balls={balls} commentary={commentary} loading={loading} summary={summary} />
      <p className="flex items-center gap-1.5 pt-1 text-center text-[11px] text-mist-500">
        <TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Every delivery is simulated live and stored, then streamed in order with reconnect replay.
      </p>
    </div>
  );
}
