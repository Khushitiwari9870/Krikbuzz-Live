"use client";

import { PredictionPanel } from "@/components/predict/prediction-panel";

export default function PredictPage() {
  return (
    <div className="space-y-4">
      <header className="pt-1">
        <h1 className="text-display text-xl font-extrabold tracking-tight md:text-2xl">Predictions</h1>
        <p className="mt-1 text-sm text-mist-500">
          Call the next over, earn points and climb the leaderboard.
        </p>
      </header>
      <PredictionPanel />
    </div>
  );
}
