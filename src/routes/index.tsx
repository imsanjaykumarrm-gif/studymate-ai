import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AlertCircle, BookOpenCheck, ListChecks, Loader2, Sparkles } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useStudy } from "@/context/study-context";
import { errorMessage } from "@/lib/api";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/")({
  head: () =>
    pageHead(
      "Login",
      "Log in to Smart Study Material AI and turn your syllabus into topics, guides, quizzes and flashcards.",
    ),
  component: LoginPage,
});

const FEATURES = [
  { icon: Sparkles, text: "Important topics picked from your syllabus" },
  { icon: BookOpenCheck, text: "A study guide that starts with what matters most" },
  { icon: ListChecks, text: "Quizzes and flashcards for quick revision" },
];

type Mode = "login" | "signup";

function LoginPage() {
  const navigate = useNavigate();
  const { authChecked, user, profileCompleted, login, signup } = useStudy();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!authChecked || !user) return;
    void navigate({ to: profileCompleted ? "/dashboard" : "/details", replace: true });
  }, [authChecked, user, profileCompleted, navigate]);

  const switchMode = (nextMode: Mode) => {
    setMode(nextMode);
    setError("");
    setConfirmPassword("");
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Please enter your email address.");
      return;
    }
    if (!password) {
      setError("Please enter your password.");
      return;
    }

    if (mode === "signup") {
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
        setError("Password must be at least 8 characters and include a letter and a number.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const result =
        mode === "signup"
          ? await signup(trimmedEmail, password)
          : await login(trimmedEmail, password);
      void navigate({ to: result.profileCompleted ? "/dashboard" : "/details", replace: true });
    } catch (err) {
      setError(
        errorMessage(
          err,
          mode === "signup"
            ? "Could not create your account. Please try again."
            : "Could not log you in. Please try again.",
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between bg-gradient-primary p-12 text-primary-foreground lg:flex">
        <p className="text-sm font-semibold uppercase tracking-widest opacity-80">
          For school and college students
        </p>
        <div>
          <h2 className="max-w-md text-4xl font-extrabold leading-tight">
            Upload your syllabus. Get a study plan in seconds.
          </h2>
          <ul className="mt-8 space-y-4">
            {FEATURES.map((feature) => (
              <li key={feature.text} className="flex items-center gap-3 text-base font-medium">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-foreground/15">
                  <feature.icon className="h-4 w-4" />
                </span>
                {feature.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm opacity-80">Smart Study Material AI</p>
      </div>

      <div className="relative flex items-center justify-center p-4 sm:p-8">
        <div className="absolute right-4 top-4">
          <ThemeToggle />
        </div>
        <Card className="w-full max-w-md p-6 sm:p-8">
          <Logo />
          <h1 className="mt-6 text-2xl font-bold tracking-tight">
            {mode === "signup" ? "Create your account" : "Welcome back"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {mode === "signup"
              ? "Sign up to save your subjects, guides, chats and quiz progress."
              : "Log in to continue studying."}
          </p>

          <form onSubmit={(event) => void onSubmit(event)} className="mt-6 space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                disabled={submitting}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setError("");
                }}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                placeholder={
                  mode === "signup" ? "At least 8 chars, letter & number" : "Your password"
                }
                value={password}
                disabled={submitting}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setError("");
                }}
              />
            </div>

            {mode === "signup" ? (
              <div className="space-y-2">
                <Label htmlFor="confirm-password">Confirm Password</Label>
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  disabled={submitting}
                  onChange={(event) => {
                    setConfirmPassword(event.target.value);
                    setError("");
                  }}
                />
              </div>
            ) : null}

            {error ? (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </p>
            ) : null}

            <Button
              type="submit"
              disabled={submitting}
              className="h-11 w-full text-base font-semibold"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {mode === "signup"
                ? submitting
                  ? "Creating account…"
                  : "Create account"
                : submitting
                  ? "Logging in…"
                  : "Login"}
            </Button>
          </form>

          <p className="mt-5 text-center text-sm text-muted-foreground">
            {mode === "signup" ? "Already have an account?" : "New here?"}{" "}
            <button
              type="button"
              disabled={submitting}
              onClick={() => switchMode(mode === "signup" ? "login" : "signup")}
              className="font-semibold text-accent-foreground underline-offset-4 hover:underline"
            >
              {mode === "signup" ? "Log in" : "Create account"}
            </button>
          </p>
        </Card>
      </div>
    </div>
  );
}
