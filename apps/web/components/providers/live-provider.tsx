"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { oversText, runRate, type BallPayload, type BatterScorePayload, type ChatMessagePayload, type InningsSummaryPayload, type ScoreboardPayload } from "@krikbuzz/shared";
import { api } from "@/lib/api";
import { LiveSocket, type SocketStatus } from "@/lib/ws-client";

const MAX_BALLS = 400;
const MAX_CHAT = 120;

function maybeNotifyWicket(ball: BallPayload): void {
  if (typeof window === "undefined" || !ball.isWicket) {
    return;
  }
  if (!("Notification" in window) || Notification.permission !== "granted") {
    return;
  }
  if (window.localStorage.getItem("krikbuzz-wicket-alerts") === "off") {
    return;
  }
  const title = `Wicket! ${ball.batsman} ${ball.wicketType ?? "out"}`;
  const body = `${ball.battingTeam} ${ball.teamRuns}/${ball.teamWickets} after ${oversText(ball.legalBalls)} overs`;
  try {
    new Notification(title, { body, tag: `krikbuzz-wicket-${ball.seq}`, icon: "/icon.svg" });
  } catch {
    return;
  }
}

interface LiveContextValue {
  status: SocketStatus;
  attempts: number;
  loading: boolean;
  loadError: string | null;
  scoreboard: ScoreboardPayload | null;
  balls: BallPayload[];
  commentary: Record<number, string>;
  commentaryProviders: Record<number, string>;
  chat: ChatMessagePayload[];
  summary: InningsSummaryPayload | null;
  lastBallAt: number | null;
  refreshChat: () => Promise<void>;
  receiveLocalChat: (message: ChatMessagePayload) => void;
  overCompletedAt: number;
}

const LiveContext = createContext<LiveContextValue | null>(null);

export function LiveProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SocketStatus>("connecting");
  const [attempts, setAttempts] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [scoreboard, setScoreboard] = useState<ScoreboardPayload | null>(null);
  const [balls, setBalls] = useState<BallPayload[]>([]);
  const [commentary, setCommentary] = useState<Record<number, string>>({});
  const [commentaryProviders, setCommentaryProviders] = useState<Record<number, string>>({});
  const [chat, setChat] = useState<ChatMessagePayload[]>([]);
  const [summary, setSummary] = useState<InningsSummaryPayload | null>(null);
  const [lastBallAt, setLastBallAt] = useState<number | null>(null);
  const [overCompletedAt, setOverCompletedAt] = useState(0);
  const socketRef = useRef<LiveSocket | null>(null);
  const chatIdsRef = useRef<Set<string>>(new Set());

  const applyBall = useCallback((ball: BallPayload) => {
    if (ball.commentary) {
      setCommentary((current) => ({ ...current, [ball.seq]: ball.commentary as string }));
    }
    setBalls((current) => {
      if (current.some((existing) => existing.seq === ball.seq)) {
        return current;
      }
      const next = [ball, ...current];
      return next.length > MAX_BALLS ? next.slice(0, MAX_BALLS) : next;
    });
    const previousBatters = scoreboardRef.current?.batters ?? [];
    const previousForFaced = previousBatters.find((entry) => entry.name === ball.batsman);
    const nextBatters: BatterScorePayload[] = [
      {
        name: ball.batsman,
        runs: (previousForFaced?.runs ?? 0) + ball.runsBat,
        balls: (previousForFaced?.balls ?? 0) + (ball.isLegal ? 1 : 0),
      },
    ];
    for (const entry of previousBatters) {
      if (entry.name !== ball.batsman) {
        nextBatters.push(entry);
      }
    }
    const partner = nextBatters.find((entry) => entry.name === ball.nonStriker);
    if (!partner) {
      nextBatters.push({ name: ball.nonStriker, runs: 0, balls: 0 });
    }
    const nextScoreboard: ScoreboardPayload = {
      matchId: ball.matchId,
      cycle: ball.cycle,
      innings: ball.innings,
      battingTeam: ball.battingTeam,
      bowlingTeam: ball.bowlingTeam,
      runs: ball.teamRuns,
      wickets: ball.teamWickets,
      legalBalls: ball.legalBalls,
      oversText: oversText(ball.legalBalls),
      oversLimit: scoreboardRef.current?.oversLimit ?? 20,
      runRate: runRate(ball.teamRuns, ball.legalBalls),
      extras: scoreboardRef.current?.extras ?? 0,
      target: ball.target,
      status: "live",
      striker: ball.batsman,
      nonStriker: ball.nonStriker,
      bowler: ball.bowler,
      firstInningsRuns: scoreboardRef.current?.firstInningsRuns ?? null,
      batters: nextBatters,
      updatedAt: ball.createdAt,
    };
    scoreboardRef.current = nextScoreboard;
    setScoreboard(nextScoreboard);
    setLastBallAt(Date.now());
    maybeNotifyWicket(ball);
    if (ball.overComplete) {
      setOverCompletedAt(Date.now());
    }
  }, []);

  const scoreboardRef = useRef<ScoreboardPayload | null>(null);

  const refreshChat = useCallback(async () => {
    const result = await api.chatHistory(50).catch(() => null);
    if (!result) {
      return;
    }
    const seen = new Set<string>();
    const next: ChatMessagePayload[] = [];
    for (const message of result.messages.slice().reverse()) {
      if (seen.has(message.id)) continue;
      seen.add(message.id);
      next.push(message);
    }
    chatIdsRef.current = seen;
    setChat(next.slice(0, MAX_CHAT));
  }, []);

  const receiveLocalChat = useCallback((message: ChatMessagePayload) => {
    setChat((current) => {
      if (chatIdsRef.current.has(message.id)) {
        return current;
      }
      chatIdsRef.current.add(message.id);
      const next = [...current, message];
      return next.length > MAX_CHAT ? next.slice(next.length - MAX_CHAT) : next;
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    let socket: LiveSocket | null = null;

    async function bootstrap() {
      const chatPromise = refreshChat();
      const state = await api.matchState().catch(() => null);
      if (!state) {
        if (!cancelled) {
          setLoadError("Could not load the live match centre. Retrying…");
          setLoading(false);
        }
        return;
      }
      if (cancelled) {
        return;
      }
      scoreboardRef.current = state.scoreboard;
      setScoreboard(state.scoreboard);
      setSummary(state.summary);
      const initial = state.balls.slice().reverse();
      for (const ball of initial) {
        if (ball.commentary) {
          setCommentary((current) => ({ ...current, [ball.seq]: ball.commentary as string }));
        }
      }
      setBalls(initial);
      const newestSeq = initial.length > 0 ? initial[0]?.seq ?? 0 : 0;
      setLastBallAt(Date.now());
      setLoading(false);
      await chatPromise.catch(() => null);

      socket = new LiveSocket({
        onStatus: (nextStatus, nextAttempts) => {
          setStatus(nextStatus);
          setAttempts(nextAttempts);
        },
        onBall: (seq, payload) => {
          const ball = payload as BallPayload;
          applyBall(ball);
        },
        onCommentary: (seq, text, provider) => {
          setCommentary((current) => ({ ...current, [seq]: text }));
          setCommentaryProviders((current) => ({ ...current, [seq]: provider }));
        },
        onChat: (message) => {
          if (message) {
            receiveLocalChat(message as ChatMessagePayload);
          }
        },
        onSummary: (payload) => {
          if (payload) {
            setSummary(payload as InningsSummaryPayload);
          }
        },
        onSynced: () => {
          setLoadError(null);
        },
      });
      socketRef.current = socket;
      socket.start(newestSeq);
    }

    void bootstrap();
    return () => {
      cancelled = true;
      socket?.stop();
      socketRef.current = null;
    };
  }, [applyBall, receiveLocalChat, refreshChat]);

  useEffect(() => {
    if (!loadError) {
      return;
    }
    const timer = setInterval(() => {
      void api.matchState().then((state) => {
        scoreboardRef.current = state.scoreboard;
        setScoreboard(state.scoreboard);
        const initial = state.balls.slice().reverse();
        setBalls(initial);
        setLoading(false);
        setLoadError(null);
        if (socketRef.current) {
          socketRef.current.stop();
        }
        const socket = new LiveSocket({
          onStatus: (nextStatus, nextAttempts) => {
            setStatus(nextStatus);
            setAttempts(nextAttempts);
          },
          onBall: (seq, payload) => {
            applyBall(payload as BallPayload);
          },
          onCommentary: (seq, text, provider) => {
            setCommentary((current) => ({ ...current, [seq]: text }));
            setCommentaryProviders((current) => ({ ...current, [seq]: provider }));
          },
          onChat: (message) => {
            if (message) {
              receiveLocalChat(message as ChatMessagePayload);
            }
          },
          onSummary: (payload) => {
            if (payload) {
              setSummary(payload as InningsSummaryPayload);
            }
          },
          onSynced: () => {
            setLoadError(null);
          },
        });
        socketRef.current = socket;
        socket.start(state.balls.length > 0 ? state.balls[state.balls.length - 1]?.seq ?? 0 : 0);
      });
    }, 8000);
    return () => clearInterval(timer);
  }, [applyBall, loadError, receiveLocalChat]);

  const value = useMemo<LiveContextValue>(
    () => ({
      status,
      attempts,
      loading,
      loadError,
      scoreboard,
      balls,
      commentary,
      commentaryProviders,
      chat,
      summary,
      lastBallAt,
      refreshChat,
      receiveLocalChat,
      overCompletedAt,
    }),
    [status, attempts, loading, loadError, scoreboard, balls, commentary, commentaryProviders, chat, summary, lastBallAt, refreshChat, receiveLocalChat, overCompletedAt],
  );

  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

export function useLive(): LiveContextValue {
  const context = useContext(LiveContext);
  if (!context) {
    throw new Error("useLive must be used within LiveProvider");
  }
  return context;
}
