import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { BookOpenCheck, ListChecks, Sparkles } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void navigate({ to: "/details" });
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
          <h1 className="mt-6 text-2xl font-bold tracking-tight">Welcome back</h1>
          <p className="mt-1 text-sm text-muted-foreground">Log in to continue studying.</p>

          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder="Your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            <Button type="submit" className="h-11 w-full text-base font-semibold">
              Login
            </Button>
          </form>

          <p className="mt-5 text-center text-sm text-muted-foreground">
            New here?{" "}
            <Link to="/details" className="font-semibold text-accent-foreground underline-offset-4 hover:underline">
              Create account
            </Link>
          </p>
          <p className="mt-4 rounded-lg bg-muted px-3 py-2 text-center text-xs text-muted-foreground">
            Sample login: any email and password will let you in.
          </p>
        </Card>
      </div>
    </div>
  );
}
