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
      className="group shrink-0 rounded-full bg-card"
      onClick={toggleTheme}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
    >
      <span
        key={theme}
        className="animate-gentle-pop inline-flex items-center justify-center transition-transform duration-300 group-hover:rotate-12"
      >
        {dark ? (
          <Sun className="h-4 w-4 text-highlight" />
        ) : (
          <Moon className="h-4 w-4 text-primary" />
        )}
      </span>
    </Button>
  );
}
