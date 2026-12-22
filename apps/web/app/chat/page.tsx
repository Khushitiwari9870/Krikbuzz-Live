"use client";

import { ChatPanel } from "@/components/chat/chat-panel";

export default function ChatPage() {
  return (
    <div className="space-y-4">
      <header className="pt-1">
        <h1 className="text-display text-xl font-extrabold tracking-tight md:text-2xl">Fan chat</h1>
        <p className="mt-1 text-sm text-mist-500">Live banter with everyone watching the match.</p>
      </header>
      <ChatPanel />
    </div>
  );
}
