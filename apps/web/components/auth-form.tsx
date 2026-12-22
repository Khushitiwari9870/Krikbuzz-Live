"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const { login, signup } = useAuth();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      if (mode === "signup") {
        await signup(name.trim(), email.trim(), password);
      } else {
        await login(email.trim(), password);
      }
      router.push("/");
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Authentication failed";
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  const isSignup = mode === "signup";

  return (
    <div className="mx-auto max-w-md pt-6 md:pt-12">
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">{isSignup ? "Create your fan account" : "Welcome back"}</CardTitle>
          <CardDescription>
            {isSignup
              ? "Predict overs, join the chat and climb the leaderboard."
              : "Log in to continue predicting and chatting."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            {isSignup ? (
              <div>
                <label htmlFor="name" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-mist-500">
                  Name
                </label>
                <Input
                  id="name"
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Khushi Tiwari"
                  required
                  minLength={2}
                  maxLength={60}
                />
              </div>
            ) : null}
            <div>
              <label htmlFor="email" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-mist-500">
                Email
              </label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
              />
            </div>
            <div>
              <label htmlFor="password" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-mist-500">
                Password
              </label>
              <Input
                id="password"
                type="password"
                autoComplete={isSignup ? "new-password" : "current-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 8 characters"
                required
                minLength={isSignup ? 8 : 1}
              />
            </div>
            {error ? (
              <Alert tone="danger">
                <span>{error}</span>
              </Alert>
            ) : null}
            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              {busy ? "Just a second…" : isSignup ? "Create account" : "Log in"}
            </Button>
          </form>
          <p className="mt-4 text-center text-sm text-mist-500">
            {isSignup ? "Already have an account? " : "New to Krikbuzz? "}
            <Link href={isSignup ? "/login" : "/signup"} className="font-semibold text-field-400 underline-offset-2 hover:underline">
              {isSignup ? "Log in" : "Create one"}
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
