"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { shortEventLabel } from "@krikbuzz/shared";
import type { BallPayload, BatterScorePayload, ScoreboardPayload } from "@krikbuzz/shared";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const chipTone = (event: string) => {
  switch (event) {
    case "SIX":
      return "border-gold-400/60 bg-gold-400/20 text-gold-400";
    case "FOUR":
      return "border-field-400/50 bg-field-500/20 text-field-300";
    case "WICKET":
      return "border-flare-500/60 bg-flare-500/20 text-flare-500";
    case "WIDE":
    case "NO_BALL":
      return "border-mist-500/40 bg-mist-500/15 text-mist-300";
    default:
      return "border-ink-500 bg-ink-700 text-mist-300";
  }
};

export function ScoreHero({ scoreboard, balls, loading }: { scoreboard: ScoreboardPayload | null; balls: BallPayload[]; loading: boolean }) {
  const reduceMotion = useReducedMotion();
  if (loading || !scoreboard) {
    return (
      <section aria-busy="true" className="glass-panel rounded-2xl p-5">
        <div className="flex items-center justify-between">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-6 w-16 rounded-full" />
        </div>
        <Skeleton className="mt-4 h-14 w-48" />
        <div className="mt-4 flex gap-2">
          <Skeleton className="h-7 w-20 rounded-full" />
          <Skeleton className="h-7 w-20 rounded-full" />
        </div>
        <div className="mt-5 flex gap-1.5">
          {Array.from({ length: 8 }).map((_, index) => (
            <Skeleton key={index} className="h-8 w-8 rounded-full" />
          ))}
        </div>
      </section>
    );
  }

  const recent = balls.slice(0, 8).slice().reverse();
  const chasing = scoreboard.target !== null;

  return (
    <section
      aria-label="Live scoreboard"
      className="glass-panel relative overflow-hidden rounded-2xl p-5 md:p-6"
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-field-400/70 to-transparent" aria-hidden="true" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-display text-lg font-extrabold tracking-tight text-frost-100 md:text-xl">
            {scoreboard.battingTeam}
            <span className="text-mist-500"> vs </span>
            <span className="text-mist-400">{scoreboard.bowlingTeam}</span>
          </h1>
          <p className="mt-0.5 text-xs font-medium text-mist-500">
            Demo T20 · Innings {scoreboard.innings} · Cycle {scoreboard.cycle}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="live">
            <span className="live-dot h-1.5 w-1.5 rounded-full bg-field-400" aria-hidden="true" />
            Live
          </Badge>
          {scoreboard.status === "between-innings" ? <Badge tone="gold">Innings break</Badge> : null}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-x-5 gap-y-2">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={`${scoreboard.runs}-${scoreboard.wickets}`}
            initial={reduceMotion ? false : { opacity: 0.2, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: "spring", stiffness: 380, damping: 26 }}
            className="text-hero-score text-5xl font-extrabold text-frost-100 md:text-6xl"
            aria-live="polite"
          >
            {scoreboard.runs}
            <span className="text-mist-500">/</span>
            <span className="text-flare-500">{scoreboard.wickets}</span>
          </motion.div>
        </AnimatePresence>
        <div className="pb-1.5">
          <span className="text-display text-base font-semibold text-mist-300">({scoreboard.oversText}/{scoreboard.oversLimit} ov)</span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <StatChip label="CRR" value={scoreboard.runRate.toFixed(2)} tone="field" />
        {chasing ? <StatChip label="Target" value={`${scoreboard.target}`} tone="gold" /> : null}
        {scoreboard.firstInningsRuns !== null ? (
          <StatChip label="1st inns" value={`${scoreboard.firstInningsRuns}`} tone="neutral" />
        ) : null}
        {scoreboard.extras > 0 ? <StatChip label="Extras" value={`${scoreboard.extras}`} tone="neutral" /> : null}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-mist-300">
        <BatterLine
          name={scoreboard.striker}
          onStrike
          score={scoreboard.batters.find((entry) => entry.name === scoreboard.striker) ?? null}
        />
        <BatterLine
          name={scoreboard.nonStriker}
          onStrike={false}
          score={scoreboard.batters.find((entry) => entry.name === scoreboard.nonStriker) ?? null}
        />
        <span className="text-mist-500">bowling {scoreboard.bowler}</span>
      </div>

      {recent.length > 0 ? (
        <div className="mt-5">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-mist-500">Recent deliveries</p>
          <div className="relative">
            <div className="scrollbar-none flex gap-1.5 overflow-x-auto pr-8" role="list" aria-label="Recent deliveries">
              {recent.map((ball) => (
                <motion.span
                  key={ball.seq}
                  initial={reduceMotion ? false : { scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: "spring", stiffness: 420, damping: 24 }}
                  role="listitem"
                  aria-label={`Ball ${ball.ballLabel}: ${ball.event}`}
                  className={cn(
                    "flex h-9 min-w-9 shrink-0 items-center justify-center rounded-full border px-2 text-sm font-extrabold",
                    chipTone(ball.event),
                  )}
                >
                  {shortEventLabel(ball.event)}
                </motion.span>
              ))}
            </div>
            <span
              className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-ink-850 to-transparent"
              aria-hidden="true"
            />
          </div>
        </div>
      ) : null}
    </section>
  );
}

function BatterLine({ name, onStrike, score }: { name: string; onStrike: boolean; score: BatterScorePayload | null }) {
  return (
    <span className="inline-flex items-baseline gap-1.5">
      <span className={onStrike ? "font-semibold text-frost-100" : "text-mist-300"}>{name}</span>
      {onStrike ? <span className="text-field-400" aria-label="on strike">*</span> : null}
      {score && score.balls > 0 ? (
        <span className="text-hero-score text-[12px] font-semibold text-mist-400">
          {score.runs} ({score.balls})
        </span>
      ) : null}
    </span>
  );
}

function StatChip({ label, value, tone }: { label: string; value: string; tone: "field" | "gold" | "neutral" }) {
  const tones = {
    field: "border-field-500/35 bg-field-500/10 text-field-300",
    gold: "border-gold-400/35 bg-gold-400/10 text-gold-400",
    neutral: "border-ink-600 bg-ink-800 text-mist-300",
  };
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold", tones[tone])}>
      <span className="text-[10px] font-bold uppercase tracking-wider opacity-70">{label}</span>
      <span className="text-hero-score">{value}</span>
    </span>
  );
}
