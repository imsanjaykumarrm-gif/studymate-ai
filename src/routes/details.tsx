import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Building2, School } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";

import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useStudy } from "@/context/study-context";
import { pageHead } from "@/lib/seo";
import type { StudentKind } from "@/lib/study-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/details")({
  head: () =>
    pageHead("Personal Details", "Tell us about yourself so your study material fits your school or college."),
  component: DetailsPage,
});

function Choice({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
        selected
          ? "border-primary bg-primary text-primary-foreground"
          : "bg-card text-foreground hover:bg-accent",
      )}
    >
      {children}
    </button>
  );
}

function DetailsPage() {
  const navigate = useNavigate();
  const { saveProfile } = useStudy();
  const [name, setName] = useState("");
  const [dob, setDob] = useState("");
  const [isStudent, setIsStudent] = useState<boolean | null>(null);
  const [kind, setKind] = useState<StudentKind | null>(null);
  const [institution, setInstitution] = useState("");
  const [error, setError] = useState("");

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError("Please enter your name.");
      return;
    }
    if (isStudent === null) {
      setError("Please tell us whether you are a student.");
      return;
    }
    if (isStudent && !kind) {
      setError("Please choose School or College.");
      return;
    }
    saveProfile({
      name: name.trim(),
      dob,
      isStudent,
      kind: isStudent && kind ? kind : "college",
      institution: isStudent ? institution.trim() : "",
    });
    void navigate({ to: "/dashboard" });
  };

  const institutionLabel = kind === "school" ? "School Name" : "College Name";

  return (
    <div className="min-h-screen bg-background">
      <header className="flex items-center justify-between p-4 sm:px-8">
        <Logo />
        <ThemeToggle />
      </header>
      <div className="flex justify-center px-4 pb-12 pt-4">
        <Card className="w-full max-w-lg p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-wide text-accent-foreground">
            Step 2 of 2
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Personal details</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            This helps us set up the right subjects for you.
          </p>

          <form onSubmit={onSubmit} className="mt-6 space-y-5">
            <div className="space-y-2">
              <Label htmlFor="name">Student Name</Label>
              <Input
                id="name"
                placeholder="e.g. Priya Raman"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setError("");
                }}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dob">Date of Birth</Label>
              <Input id="dob" type="date" value={dob} onChange={(event) => setDob(event.target.value)} />
            </div>

            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-medium">Are you a student?</legend>
              <div className="flex gap-3">
                <Choice selected={isStudent === true} onClick={() => { setIsStudent(true); setError(""); }}>
                  Yes
                </Choice>
                <Choice selected={isStudent === false} onClick={() => { setIsStudent(false); setError(""); }}>
                  No
                </Choice>
              </div>
            </fieldset>

            {isStudent ? (
              <fieldset className="space-y-2">
                <legend className="mb-2 text-sm font-medium">Where do you study?</legend>
                <div className="flex gap-3">
                  <Choice selected={kind === "school"} onClick={() => { setKind("school"); setError(""); }}>
                    <School className="h-4 w-4" /> School
                  </Choice>
                  <Choice selected={kind === "college"} onClick={() => { setKind("college"); setError(""); }}>
                    <Building2 className="h-4 w-4" /> College
                  </Choice>
                </div>
              </fieldset>
            ) : null}

            {isStudent && kind ? (
              <div className="space-y-2">
                <Label htmlFor="institution">{institutionLabel}</Label>
                <Input
                  id="institution"
                  placeholder={kind === "school" ? "e.g. Green Valley Public School" : "e.g. City Engineering College"}
                  value={institution}
                  onChange={(event) => setInstitution(event.target.value)}
                />
              </div>
            ) : null}

            {error ? (
              <p role="alert" className="text-sm font-medium text-destructive">
                {error}
              </p>
            ) : null}

            <Button type="submit" className="h-11 w-full text-base font-semibold">
              Continue <ArrowRight className="h-4 w-4" />
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
