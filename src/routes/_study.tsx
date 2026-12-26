import { Link, Outlet, createFileRoute, useNavigate, useRouterState } from "@tanstack/react-router";
import { Loader2, LogOut, UserRound } from "lucide-react";
import { useEffect } from "react";

import { AppSidebar } from "@/components/app-sidebar";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { useStudy } from "@/context/study-context";

export const Route = createFileRoute("/_study")({
  component: StudyLayout,
});

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

function StudyLayout() {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (router) => router.location.pathname });
  const {
    authChecked,
    user,
    profileCompleted,
    profile,
    subjects,
    currentSubject,
    setCurrentSubjectId,
    logout,
  } = useStudy();

  useEffect(() => {
    if (!authChecked) return;
    if (!user) {
      void navigate({ to: "/", replace: true });
      return;
    }
    if (!profileCompleted) {
      void navigate({ to: "/details", replace: true });
    }
  }, [authChecked, user, profileCompleted, navigate]);

  if (!authChecked || !user || !profileCompleted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b bg-card/90 px-3 backdrop-blur-md sm:gap-3 sm:px-5">
            <SidebarTrigger className="shrink-0 text-foreground" />
            <div className="min-w-0 flex-1">
              <p className="hidden text-[11px] font-bold uppercase tracking-wider text-muted-foreground sm:block">
                Current subject
              </p>
              {currentSubject ? (
                <Select value={currentSubject.id} onValueChange={setCurrentSubjectId}>
                  <SelectTrigger
                    aria-label="Current subject"
                    className="h-8 w-full max-w-xs border-0 bg-transparent px-0 text-left text-sm font-semibold shadow-none focus:ring-0 sm:h-6 [&>span]:truncate"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {subjects.map((subject) => (
                      <SelectItem key={subject.id} value={subject.id}>
                        {subject.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <p className="truncate text-sm font-semibold text-muted-foreground">
                  No subject yet
                </p>
              )}
            </div>
            <ThemeToggle />
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label="Account menu"
                className="flex shrink-0 cursor-pointer items-center gap-2 rounded-full border bg-card py-1 pl-1 pr-1 outline-hidden transition-[background-color,border-color,transform] duration-150 hover:border-primary/40 hover:bg-accent/60 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring sm:pr-3"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground ring-2 ring-highlight/25">
                  {initials(profile.name) || "S"}
                </span>
                <span
                  data-testid="student-name"
                  className="hidden max-w-36 truncate text-sm font-semibold sm:block"
                >
                  {profile.name}
                </span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <p className="truncate">{profile.name}</p>
                  <p className="truncate text-xs font-normal text-muted-foreground">{user.email}</p>
                  {profile.institution ? (
                    <p className="truncate text-xs font-normal text-muted-foreground">
                      {profile.institution}
                    </p>
                  ) : null}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link to="/details">
                    <UserRound className="h-4 w-4" /> Edit details
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={(event) => {
                    event.preventDefault();
                    void logout().then(() => navigate({ to: "/", replace: true }));
                  }}
                >
                  <LogOut className="h-4 w-4" /> Log out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </header>
          <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
            <div key={pathname} className="animate-page-enter">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
