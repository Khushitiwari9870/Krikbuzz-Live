"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { shortEventLabel } from "@krikbuzz/shared";
import { CircleDot, Sparkles } from "lucide-react";
import type { BallPayload, InningsSummaryPayload } from "@krikbuzz/shared";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, eventSummary } from "@/lib/utils";
import { useLive } from "@/components/providers/live-provider";

export function BallFeed({ balls, commentary, loading, summary }: { balls: BallPayload[]; commentary: Record<number, string>; loading: boolean; summary: InningsSummaryPayload | null }) {
  const reduceMotion = useReducedMotion();
  const { status, commentaryProviders } = useLive();

  if (loading) {
    return (
      <section className="glass-panel rounded-2xl p-4" aria-busy="true">
        <Skeleton className="h-6 w-32" />
        <div className="mt-4 space-y-3">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-14 w-full" />
          ))}
        </div>
      </section>
    );
  }

  const overs: Array<{ overNumber: number; balls: BallPayload[]; runs: number }> = [];
  for (const ball of balls) {
    const current = overs.length > 0 ? overs[overs.length - 1] : undefined;
    if (current && current.overNumber === ball.over && current.balls[0]?.cycle === ball.cycle && current.balls[0]?.innings === ball.innings) {
      current.balls.push(ball);
      current.runs += ball.runsBat + ball.runsExtra;
    } else {
      overs.push({ overNumber: ball.over, balls: [ball], runs: ball.runsBat + ball.runsExtra });
    }
  }

  return (
    <section aria-label="Ball by ball feed" className="space-y-3">
      {summary ? (
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-panel rounded-2xl border-gold-400/25 p-4"
        >
          <div className="flex items-center gap-2">
            <Badge tone="gold">Innings {summary.innings} report</Badge>
            <span className="text-sm font-semibold text-frost-100">
              {summary.battingTeam} {summary.runs}/{summary.wickets} ({summary.oversText} ov)
            </span>
          </div>
          <ul className="mt-2.5 space-y-1.5">
            {summary.highlights.map((line, index) => (
              <li key={index} className="flex gap-2 text-[13px] leading-relaxed text-mist-300">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gold-400/80" aria-hidden="true" />
                {line}
              </li>
            ))}
          </ul>
        </motion.div>
      ) : null}

      <div className="glass-panel overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-ink-800 px-4 py-3">
          <h2 className="text-display text-sm font-bold text-frost-100">Ball by ball</h2>
          {status !== "live" ? <Badge tone="gold">Stream paused</Badge> : <span className="text-[11px] text-mist-500">Newest first</span>}
        </div>
        <div aria-live="polite" className="divide-y divide-ink-800/70">
          {overs.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
              <CircleDot className="h-7 w-7 text-field-500/60" aria-hidden="true" />
              <p className="text-sm text-mist-400">The first ball of the match is on its way.</p>
              <p className="text-xs text-mist-500">The simulator delivers a ball every few seconds.</p>
            </div>
          ) : (
            overs.map((over) => (
              <div key={`${over.balls[0]?.cycle}-${over.balls[0]?.innings}-${over.overNumber}`}>
                <div className="flex items-center gap-2 bg-ink-850/60 px-4 py-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-mist-500">
                    Over {over.overNumber}
                  </span>
                  <span className="text-[11px] font-semibold text-mist-500">· {over.runs} run{over.runs === 1 ? "" : "s"}</span>
                </div>
                <AnimatePresence initial={false}>
                  {over.balls.map((ball) => (
                    <motion.article
                      key={ball.seq}
                      initial={reduceMotion ? false : { opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ type: "spring", stiffness: 350, damping: 28 }}
                      className="px-4 py-3"
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-hero-score w-10 shrink-0 text-center text-xs font-bold text-mist-500">
                          {ball.ballLabel}
                        </span>
                        <span
                          className={cn(
                            "flex h-8 min-w-8 items-center justify-center rounded-full border px-2 text-sm font-extrabold",
                            chipTone(ball.event),
                          )}
                          aria-hidden="true"
                        >
                          {shortEventLabel(ball.event)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-semibold text-frost-100">
                            {eventSummary(ball.event)} · {ball.batsman}
                            {ball.wicketType ? ` (${ball.wicketType})` : ""}
                          </p>
                          <p className="truncate text-[11px] text-mist-500">
                            {ball.bowler} · {ball.teamRuns}/{ball.teamWickets}
                          </p>
                        </div>
                        <span className="text-hero-score shrink-0 text-xs font-bold text-mist-400">
                          {ball.runsBat + ball.runsExtra > 0 ? `+${ball.runsBat + ball.runsExtra}` : ""}
                        </span>
                      </div>
                      {commentary[ball.seq] ? (
                        <motion.p
                          initial={reduceMotion ? false : { opacity: 0 }}
                          animate={{ opacity: 1 }}
                          className="mt-1.5 border-l-2 border-field-500/40 pl-2.5 text-[12.5px] italic leading-relaxed text-mist-300"
                        >
                          {commentaryProviders[ball.seq] && commentaryProviders[ball.seq] !== "engine" ? (
                            <span className="mr-1.5 inline-flex translate-y-0.5 items-center gap-1 rounded-full border border-field-500/40 bg-field-500/10 px-1.5 py-0.5 text-[10px] font-bold not-italic text-field-300" title={`Generated by ${commentaryProviders[ball.seq]}`}>
                              <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                              AI
                            </span>
                          ) : null}
                          {commentary[ball.seq]}
                        </motion.p>
                      ) : null}
                    </motion.article>
                  ))}
                </AnimatePresence>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}

function chipTone(event: string) {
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
}
