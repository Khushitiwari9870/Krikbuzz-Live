"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Lock, Sparkles, TimerReset } from "lucide-react";
import { PREDICTION_BUCKETS, type PredictionPayload } from "@krikbuzz/shared";
import { api, ApiError } from "@/lib/api";
import { useLive } from "@/components/providers/live-provider";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert } from "@/components/ui/alert";
import { cn } from "@/lib/utils";

interface PredictionRecord extends PredictionPayload {
  inningsLabel: string;
}

const BUCKET_HINTS: Record<string, string> = {
  "0-5": "Tight over, maybe a wicket",
  "6-10": "Solid over, busy running",
  "11+": "Boundary blitz incoming",
};

export function PredictionPanel() {
  const { balls, overCompletedAt } = useLive();
  const { user } = useAuth();
  const [selected, setSelected] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [current, setCurrent] = useState<{ prediction: PredictionPayload | null; upcomingOver: number | null }>({
    prediction: null,
    upcomingOver: null,
  });
  const [history, setHistory] = useState<PredictionRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const upcomingOver = balls.length > 0 ? Math.max(...balls.map((ball) => ball.over)) + 1 : 1;
  const currentInnings = balls.length > 0 ? balls[0]?.innings ?? 1 : 1;

  const refresh = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    const [upcoming, mine] = await Promise.all([
      api.upcomingPrediction().catch(() => null),
      api.myPredictions().catch(() => null),
    ]);
    if (upcoming) {
      setCurrent({ prediction: upcoming.prediction, upcomingOver: upcoming.upcomingOver });
    }
    if (mine) {
      setHistory(mine.predictions.map((prediction) => ({ ...prediction, inningsLabel: `I${prediction.innings} Ov ${prediction.over}` })));
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (overCompletedAt > 0) {
      void refresh();
    }
  }, [overCompletedAt, refresh]);

  useEffect(() => {
    setCurrent((state) => ({ ...state, prediction: null }));
    setSelected(null);
    setNotice(null);
  }, [upcomingOver]);

  const locked = current.prediction !== null || current.upcomingOver !== upcomingOver;
  const mineForThisOver = history.find(
    (prediction) =>
      prediction.over === upcomingOver &&
      prediction.innings === currentInnings &&
      prediction.status === "PENDING",
  );

  async function submit(bucket: string) {
    if (locked || submitting || selected === null) {
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api.submitPrediction({ innings: currentInnings, over: upcomingOver, bucket });
      setCurrent({ prediction: result.prediction, upcomingOver });
      setNotice(`Prediction locked in for over ${upcomingOver}: ${result.prediction.bucket} runs.`);
    } catch (caught) {
      if (caught instanceof ApiError) {
        if (caught.status === 409) {
          setError("You already predicted this over.");
        } else {
          setError(caught.message);
        }
      } else {
        setError("Could not submit the prediction, please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (!user) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Log in to predict</CardTitle>
          <CardDescription>Over predictions are a fan game, so you need an account to keep score.</CardDescription>
        </CardHeader>
        <CardContent className="flex gap-2">
          <LinkLike />
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Predict over {upcomingOver}</CardTitle>
              <CardDescription>
                Pick the runs bucket for the next over. Locks the moment the first ball is bowled.
              </CardDescription>
            </div>
            <Badge tone="outline">
              <TimerReset className="h-3 w-3" aria-hidden="true" />
              Innings {currentInnings}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="grid grid-cols-3 gap-2">
              {PREDICTION_BUCKETS.map((bucket) => (
                <Skeleton key={bucket} className="h-24" />
              ))}
            </div>
          ) : locked || mineForThisOver ? (
            <div className="space-y-3">
              <Alert tone="success">
                <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {mineForThisOver
                    ? `Locked in: ${mineForThisOver.bucket} for over ${mineForThisOver.over}. Waiting for the over to finish.`
                    : `Over ${upcomingOver} is already rolling, predictions are locked.`}
                </span>
              </Alert>
              <p className="text-xs text-mist-500">
                Results and points appear right here the moment the over is complete.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Runs bucket">
              {PREDICTION_BUCKETS.map((bucket) => (
                <button
                  key={bucket}
                  type="button"
                  role="radio"
                  aria-checked={selected === bucket}
                  onClick={() => {
                    setSelected(bucket);
                    setError(null);
                  }}
                  className={cn(
                    "flex min-h-[92px] flex-col items-center justify-center gap-1.5 rounded-2xl border p-3 transition-all",
                    selected === bucket
                      ? "border-field-400 bg-field-500/15 text-field-300 shadow-glow"
                      : "border-ink-600 bg-ink-800 text-mist-300 hover:border-ink-500",
                  )}
                >
                  <span className="text-hero-score text-lg font-extrabold">{bucket}</span>
                  <span className="text-center text-[10px] leading-tight opacity-70">{BUCKET_HINTS[bucket]}</span>
                </button>
              ))}
            </div>
          )}
          {error ? (
            <Alert tone="danger" className="mt-3">
              <span>{error}</span>
            </Alert>
          ) : null}
          {notice ? (
            <Alert tone="success" className="mt-3">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{notice}</span>
            </Alert>
          ) : null}
          {!locked && !mineForThisOver ? (
            <Button
              className="mt-4 w-full"
              size="lg"
              disabled={selected === null || submitting}
              onClick={() => selected && void submit(selected)}
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {submitting ? "Locking in…" : `Lock in ${selected ?? "bucket"} for over ${upcomingOver}`}
            </Button>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Your recent predictions</CardTitle>
          <CardDescription>Exact bucket 10 points, neighbouring bucket 3 points.</CardDescription>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="py-4 text-center text-sm text-mist-500">No predictions yet. Your first one is one tap away.</p>
          ) : (
            <ul className="space-y-2">
              {history.slice(0, 8).map((prediction) => (
                <li
                  key={prediction.id}
                  className="flex items-center gap-3 rounded-xl border border-ink-700 bg-ink-800/60 px-3.5 py-2.5"
                >
                  <span className="text-[11px] font-bold uppercase tracking-wider text-mist-500">
                    {prediction.inningsLabel}
                  </span>
                  <span className="text-sm font-semibold text-frost-100">{prediction.bucket}</span>
                  {prediction.status === "PENDING" ? (
                    <Badge tone="neutral" className="ml-auto">
                      Pending
                    </Badge>
                  ) : (
                    <span className="ml-auto flex items-center gap-2">
                      <span className="text-xs text-mist-500">
                        actual {prediction.actualRuns ?? "—"}
                      </span>
                      <Badge tone={prediction.status === "EXACT" ? "live" : prediction.status === "ADJACENT" ? "gold" : "danger"}>
                        +{prediction.points}
                      </Badge>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function LinkLike() {
  return (
    <>
      <a
        href="/login"
        className="inline-flex h-11 items-center justify-center rounded-full bg-gradient-to-b from-field-400 to-field-600 px-6 text-sm font-semibold text-ink-950"
      >
        Log in
      </a>
      <a
        href="/signup"
        className="inline-flex h-11 items-center justify-center rounded-full border border-ink-600 px-6 text-sm font-semibold text-frost-100"
      >
        Create account
      </a>
    </>
  );
}
