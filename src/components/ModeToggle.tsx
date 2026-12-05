import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ThemeMode } from "@/lib/theme";

interface ModeToggleProps {
  mode: ThemeMode;
  onToggle: () => void;
  className?: string;
}

export function ModeToggle({ mode, onToggle, className }: ModeToggleProps) {
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={onToggle}
      aria-label={
        mode === "light"
          ? "Switch to dark studio rack mode"
          : "Switch to light drafting pad mode"
      }
      className={className}
    >
      {mode === "light" ? (
        <>
          <Moon aria-hidden="true" className="size-3.5" />
          <span>Studio</span>
        </>
      ) : (
        <>
          <Sun aria-hidden="true" className="size-3.5" />
          <span>Pad</span>
        </>
      )}
    </Button>
  );
}
