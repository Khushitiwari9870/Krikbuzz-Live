"use client";

import { AskPanel } from "@/components/ask/ask-panel";

export default function AskPage() {
  return (
    <div className="space-y-4">
      <header className="pt-1">
        <h1 className="text-display text-xl font-extrabold tracking-tight md:text-2xl">Ask the match</h1>
        <p className="mt-1 text-sm text-mist-500">Your AI assistant for the live game, grounded in real data.</p>
      </header>
      <AskPanel />
    </div>
  );
}
