import { Moon, Sun } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useStudy } from "@/context/study-context";

export function ThemeToggle() {
  const { theme, toggleTheme } = useStudy();
  const dark = theme === "dark";
  return (
    <Button
      variant="outline"
      size="icon"
      className="shrink-0 rounded-full bg-card"
      onClick={toggleTheme}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
    >
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}
