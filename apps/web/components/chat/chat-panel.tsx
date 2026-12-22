"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { SendHorizonal, ShieldAlert, Timer } from "lucide-react";
import { CHAT_RATE_LIMIT_MAX, CHAT_RATE_LIMIT_WINDOW_SECONDS, type ChatMessagePayload } from "@krikbuzz/shared";
import { api, ApiError } from "@/lib/api";
import { useLive } from "@/components/providers/live-provider";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { cn, formatClock, initialsOf } from "@/lib/utils";

const MAX_LENGTH = 300;

export function ChatPanel() {
  const { chat, receiveLocalChat } = useLive();
  const { user } = useAuth();
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "warning" | "danger" | "success"; message: string } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion() ?? false;

  useEffect(() => {
    const node = listRef.current;
    if (node) {
      node.scrollTop = node.scrollHeight;
    }
  }, [chat.length]);

  async function send() {
    const text = draft.trim();
    if (!text || sending) {
      return;
    }
    setSending(true);
    setFeedback(null);
    try {
      const result = await api.sendChat(text);
      receiveLocalChat(result.message);
      setDraft("");
      setFeedback({ tone: "success", message: "Sent." });
      setTimeout(() => setFeedback(null), 1500);
    } catch (caught) {
      if (caught instanceof ApiError) {
        if (caught.status === 429) {
          setFeedback({
            tone: "warning",
            message: `Slow down — the limit is ${CHAT_RATE_LIMIT_MAX} messages every ${CHAT_RATE_LIMIT_WINDOW_SECONDS} seconds.`,
          });
        } else if (caught.status === 422) {
          setFeedback({ tone: "danger", message: "That message was blocked by moderation. Keep it friendly." });
        } else if (caught.status === 503) {
          setFeedback({ tone: "warning", message: "Chat is briefly unavailable, please retry in a moment." });
        } else {
          setFeedback({ tone: "danger", message: caught.message });
        }
      } else {
        setFeedback({ tone: "danger", message: "Could not send the message, please try again." });
      }
    } finally {
      setSending(false);
    }
  }

  const remaining = MAX_LENGTH - draft.length;

  return (
    <div className="glass-panel flex h-[calc(100dvh-260px)] min-h-80 flex-col overflow-hidden rounded-2xl md:h-[calc(100dvh-220px)]">
      <div className="border-b border-ink-800 px-4 py-3">
        <h2 className="text-display text-sm font-bold text-frost-100">Fan chat</h2>
        <p className="text-[11px] text-mist-500">AI-moderated, {CHAT_RATE_LIMIT_MAX} messages per {CHAT_RATE_LIMIT_WINDOW_SECONDS}s.</p>
      </div>

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite" aria-label="Chat messages">
        {chat.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <Timer className="h-6 w-6 text-mist-500/60" aria-hidden="true" />
            <p className="text-sm text-mist-400">No messages yet.</p>
            <p className="text-xs text-mist-500">Say hello when the next ball drops.</p>
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {chat.map((message) => (
              <ChatBubble key={message.id} message={message} mine={message.user.id === user?.id} reduceMotion={reduceMotion} />
            ))}
          </AnimatePresence>
        )}
      </div>

      <AnimatePresence>
        {feedback ? (
          <motion.div initial={reduceMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <Alert tone={feedback.tone} className="m-3 mb-0">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{feedback.message}</span>
            </Alert>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {user ? (
        <div className="border-t border-ink-800 p-3">
          <div className="flex items-end gap-2">
            <Textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value.slice(0, MAX_LENGTH))}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void send();
                }
              }}
              placeholder="What a brilliant shot!"
              rows={1}
              className="max-h-24 min-h-11"
              aria-label="Message"
            />
            <Button size="icon" onClick={() => void send()} disabled={sending || draft.trim().length === 0} aria-label="Send message">
              <SendHorizonal className="h-4.5 w-4.5" aria-hidden="true" />
            </Button>
          </div>
          <div className="mt-1.5 flex justify-between px-1">
            <span className="text-[10px] text-mist-500">Enter to send · Shift+Enter for a new line</span>
            <span className={cn("text-[10px] font-semibold", remaining < 30 ? "text-gold-400" : "text-mist-500")}>
              {remaining}
            </span>
          </div>
        </div>
      ) : (
        <div className="border-t border-ink-800 p-4">
          <p className="text-center text-xs text-mist-500">
            <a href="/login" className="font-semibold text-field-400 underline-offset-2 hover:underline">
              Log in
            </a>{" "}
            to join the conversation.
          </p>
        </div>
      )}
    </div>
  );
}

function ChatBubble({ message, mine, reduceMotion }: { message: ChatMessagePayload; mine: boolean; reduceMotion: boolean }) {
  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn("flex items-end gap-2", mine && "flex-row-reverse")}
    >
      <span
        className={cn(
          "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold",
          mine ? "bg-field-500/25 text-field-300" : "bg-ink-700 text-mist-300",
        )}
        aria-hidden="true"
      >
        {initialsOf(message.user.name)}
      </span>
      <div className={cn("max-w-[78%] md:max-w-[70%]", mine && "text-right")}>
        <p className="mb-0.5 text-[10px] font-semibold text-mist-500">
          {mine ? "You" : message.user.name} · {formatClock(message.createdAt)}
        </p>
        <p
          className={cn(
            "inline-block whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-left text-[13px] leading-relaxed",
            mine ? "rounded-br-md bg-field-600/30 text-frost-100" : "rounded-bl-md bg-ink-700/80 text-frost-100",
          )}
        >
          {message.text}
        </p>
      </div>
    </motion.div>
  );
}
