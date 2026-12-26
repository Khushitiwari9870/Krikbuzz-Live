"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { BadgeCheck, Loader2, Mic, Mic2, Sparkles, Volume2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";

const SUGGESTIONS = [
  "How many runs were scored in the last over?",
  "Who is the top scorer?",
  "What is the current run rate?",
  "How many wickets have fallen?",
  "Who is the best bowler so far?",
];

interface RecognitionResultItem {
  transcript: string;
}

interface RecognitionResult extends ArrayLike<RecognitionResultItem> {
  isFinal: boolean;
}

interface RecognitionEvent {
  results: ArrayLike<RecognitionResult>;
}

interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: RecognitionEvent) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
}

type RecognitionConstructor = new () => RecognitionLike;

function recognitionConstructor(): RecognitionConstructor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const scope = window as unknown as { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export function AskPanel() {
  const { user } = useAuth();
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const recognitionRef = useRef<RecognitionLike | null>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    setVoiceSupported(recognitionConstructor() !== null);
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  async function ask(text: string) {
    const trimmed = text.trim();
    if (trimmed.length < 3 || asking) {
      return;
    }
    setAsking(true);
    setError(null);
    setAnswer(null);
    try {
      const result = await api.ask(trimmed);
      setAnswer(result.answer);
    } catch (caught) {
      if (caught instanceof ApiError) {
        if (caught.status === 429) {
          setError("You are asking a bit fast, give it a moment and try again.");
        } else {
          setError(caught.message);
        }
      } else {
        setError("Could not reach the assistant, please try again.");
      }
    } finally {
      setAsking(false);
    }
  }

  function stopListening() {
    recognitionRef.current?.stop();
    setListening(false);
  }

  function startListening() {
    const Constructor = recognitionConstructor();
    if (!Constructor || asking) {
      return;
    }
    const recognition = new Constructor();
    recognition.lang = "en-IN";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const parts: string[] = [];
      let finalResult = false;
      for (let index = 0; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (!result) {
          continue;
        }
        parts.push(result[0]?.transcript ?? "");
        finalResult = finalResult || result.isFinal;
      }
      const transcript = parts.join(" ").replace(/\s+/g, " ").trim();
      if (transcript.length > 0) {
        setQuestion(transcript.slice(0, 500));
        if (finalResult) {
          stopListening();
          void ask(transcript);
        }
      }
    };
    recognition.onend = () => setListening(false);
    recognition.onerror = () => setListening(false);
    recognitionRef.current = recognition;
    setQuestion("");
    setError(null);
    setListening(true);
    recognition.start();
  }

  function toggleListening() {
    if (listening) {
      stopListening();
    } else {
      startListening();
    }
  }

  function toggleSpeaking() {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || !answer) {
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(answer);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setSpeaking(true);
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle>Ask a question</CardTitle>
            <CardDescription>
              Answers come only from what actually happened in the stored match data.
            </CardDescription>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-field-500/15 text-field-400">
            <Mic2 className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>
      </CardHeader>
      <CardContent>
        {user ? (
          <>
            <div className="flex items-end gap-2">
              <Textarea
                value={question}
                onChange={(event) => setQuestion(event.target.value.slice(0, 500))}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void ask(question);
                  }
                }}
                placeholder={listening ? "Listening… ask about the match" : "Who is the top scorer?"}
                rows={1}
                className="min-h-11"
                aria-label="Your question"
              />
              {voiceSupported ? (
                <Button
                  size="icon"
                  variant={listening ? "primary" : "secondary"}
                  onClick={toggleListening}
                  disabled={asking}
                  aria-label={listening ? "Stop voice input" : "Ask by voice"}
                  aria-pressed={listening}
                  title="Voice question"
                  className={listening ? "animate-pulse" : undefined}
                >
                  {listening ? (
                    <Loader2 className="h-4.5 w-4.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Mic className="h-4.5 w-4.5" aria-hidden="true" />
                  )}
                </Button>
              ) : null}
              <Button size="icon" onClick={() => void ask(question)} disabled={asking || question.trim().length < 3} aria-label="Ask">
                <Sparkles className="h-4.5 w-4.5" aria-hidden="true" />
              </Button>
            </div>
            <div className="scrollbar-none mt-3 flex gap-2 overflow-x-auto pb-0.5" aria-label="Suggested questions">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => {
                    setQuestion(suggestion);
                    void ask(suggestion);
                  }}
                  className="shrink-0 rounded-full border border-ink-600 bg-ink-800 px-3.5 py-1.5 text-xs font-medium text-mist-300 transition-colors hover:border-field-500/50 hover:text-frost-100"
                >
                  {suggestion}
                </button>
              ))}
            </div>
            <div className="mt-4" aria-live="polite">
              {asking ? (
                <div className="space-y-2 rounded-xl border border-ink-700 bg-ink-800/60 p-4">
                  <Skeleton className="h-3.5 w-3/4" />
                  <Skeleton className="h-3.5 w-1/2" />
                  <p className="pt-1 text-[11px] text-mist-500">Checking the stored ball data…</p>
                </div>
              ) : null}
              <AnimatePresence>
                {answer && !asking ? (
                  <motion.div
                    initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="rounded-xl border border-field-500/30 bg-field-500/8 p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-field-400">
                        <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Grounded answer
                      </p>
                      {typeof window !== "undefined" && "speechSynthesis" in window ? (
                        <button
                          type="button"
                          onClick={toggleSpeaking}
                          className="shrink-0 rounded-full border border-field-500/40 px-2.5 py-1 text-[11px] font-semibold text-field-300 transition-colors hover:bg-field-500/15"
                          aria-label={speaking ? "Stop reading the answer" : "Read the answer aloud"}
                          aria-pressed={speaking}
                        >
                          <span className="flex items-center gap-1">
                            <Volume2 className="h-3 w-3" aria-hidden="true" />
                            {speaking ? "Stop" : "Listen"}
                          </span>
                        </button>
                      ) : null}
                    </div>
                    <p className="mt-1.5 text-[15px] leading-relaxed text-frost-100">{answer}</p>
                  </motion.div>
                ) : null}
              </AnimatePresence>
              {error ? (
                <Alert tone="warning" className="mt-1">
                  <span>{error}</span>
                </Alert>
              ) : null}
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-mist-400">
              The assistant answers from the stored match data. Log in to ask your own questions.
            </p>
            <div className="flex gap-2">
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
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
