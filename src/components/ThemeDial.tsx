import * as React from "react";
import { Check, Moon, Sun } from "lucide-react";
import {
  SPINE_VOICES,
  type ThemeMode,
  type VoiceId,
} from "@/lib/theme";
import { cn } from "@/lib/utils";

interface ThemeDialProps {
  mode: ThemeMode;
  voice: VoiceId;
  onModeChange: (mode: ThemeMode) => void;
  onVoiceChange: (voice: VoiceId) => void;
  compact?: boolean;
  className?: string;
}

function detentAngleForIndex(idx: number): number {
  const count = SPINE_VOICES.length;
  if (count <= 1) return 0;
  return -125 + (idx / (count - 1)) * 250;
}

export function ThemeDial({
  mode,
  voice,
  onModeChange,
  onVoiceChange,
  compact = false,
  className,
}: ThemeDialProps) {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const lastWheelAtRef = React.useRef<number>(0);

  const voiceIdx = Math.max(
    0,
    SPINE_VOICES.findIndex((item) => item.id === voice)
  );
  const activeVoice = SPINE_VOICES[voiceIdx] ?? SPINE_VOICES[0];
  const dialAngle = detentAngleForIndex(voiceIdx);

  const stepVoice = React.useCallback(
    (delta: number) => {
      const next =
        SPINE_VOICES[
          (voiceIdx + delta + SPINE_VOICES.length) % SPINE_VOICES.length
        ];
      onVoiceChange(next.id);
    },
    [voiceIdx, onVoiceChange]
  );

  // Close popover on outside click or Escape
  React.useEffect(() => {
    if (!open) return;

    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  // Non-passive wheel listener on trigger so scrolling the knob steps voices cleanly
  React.useEffect(() => {
    const el = triggerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const now = Date.now();
      if (now - lastWheelAtRef.current < 120) return;
      if (Math.abs(e.deltaY) < 4 && Math.abs(e.deltaX) < 4) return;
      lastWheelAtRef.current = now;
      const dir = (Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) > 0 ? 1 : -1;
      stepVoice(dir);
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [stepVoice]);

  const handleTriggerKeyDown: React.KeyboardEventHandler<HTMLButtonElement> = (
    e
  ) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      stepVoice(1);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      stepVoice(-1);
    }
  };

  return (
    <div ref={rootRef} className={cn("relative inline-flex", className)}>
      {/* Compact Machined Rotary Keycap Trigger */}
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Theme dial: ${activeVoice.name}, ${mode === "light" ? "Pad light" : "Studio dark"} mode. Click to open deck or scroll to cycle voices.`}
        title="Click for theme deck · Scroll to cycle voice"
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          "detent-key inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border-ink bg-paper text-ink cursor-pointer select-none hover:bg-paper-2",
          compact ? "min-h-8 px-2 text-xs" : "min-h-8 px-2.5 text-xs",
          open && "bg-paper-2"
        )}
      >
        {/* Mini Knurled Rotary Encoder */}
        <svg
          aria-hidden="true"
          viewBox="0 0 32 32"
          className="size-5 shrink-0"
          fill="none"
        >
          <circle
            cx="16"
            cy="16"
            r="13.5"
            stroke="var(--color-muted)"
            strokeWidth="1.6"
            strokeDasharray="2 2.2"
          />
          <circle
            cx="16"
            cy="16"
            r="9.8"
            fill="var(--color-paper-2)"
            stroke="var(--color-ink)"
            strokeWidth="1.5"
          />
          <g
            className="rotary-pointer"
            style={{
              transform: `rotate(${dialAngle}deg)`,
              transformOrigin: "16px 16px",
            }}
          >
            <line
              x1="16"
              y1="16"
              x2="16"
              y2="8.2"
              stroke="var(--color-accent)"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
          </g>
          <circle cx="16" cy="16" r="1.8" fill="var(--color-ink)" />
        </svg>

        <span className="readout text-[11px] font-bold leading-none">
          {activeVoice.shortName}
        </span>

        <span
          aria-hidden="true"
          className="inline-flex items-center border-l border-rule pl-1.5 text-muted-foreground"
        >
          {mode === "light" ? (
            <Sun className="size-3" />
          ) : (
            <Moon className="size-3" />
          )}
        </span>
      </button>

      {/* 3D Paper-Hinged Detent Cartridge & Polarity Deck */}
      {open && (
        <div
          role="dialog"
          aria-label="Theme and surface selector"
          className="detent-pop-in absolute right-0 top-full z-[400] mt-2 w-[256px] overflow-hidden rounded-[var(--radius-card)] border-[1.5px] border-ink bg-popover text-popover-foreground shadow-[var(--keycap-shadow)]"
        >
          {/* Top Encoder Header: Interactive 6-Detent Rotary Knob */}
          <div className="flex items-center gap-3 border-b border-ink bg-paper-2 px-3 py-2.5">
            <button
              type="button"
              onClick={() => stepVoice(1)}
              aria-label={`Step voice dial forward from ${activeVoice.name}`}
              title="Click knob to step to next voice"
              className="group relative flex size-10 shrink-0 items-center justify-center rounded-full cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 40 40"
                className="size-10"
                fill="none"
              >
                {/* 6 Color-Coded Perimeter Detent Dots */}
                {SPINE_VOICES.map((item, idx) => {
                  const deg = detentAngleForIndex(idx);
                  const rad = ((deg - 90) * Math.PI) / 180;
                  const cx = 20 + 17.2 * Math.cos(rad);
                  const cy = 20 + 17.2 * Math.sin(rad);
                  const active = idx === voiceIdx;
                  return (
                    <circle
                      key={item.id}
                      cx={cx.toFixed(2)}
                      cy={cy.toFixed(2)}
                      r={active ? 2.5 : 1.5}
                      fill={`var(--color-ch-${item.swatchKey})`}
                      fillOpacity={active ? 1 : 0.65}
                      stroke={active ? "var(--color-ink)" : "none"}
                      strokeWidth={active ? 0.8 : 0}
                    />
                  );
                })}
                {/* Knurled Bezel Ring */}
                <circle
                  cx="20"
                  cy="20"
                  r="13.2"
                  stroke="var(--color-muted)"
                  strokeWidth="1.4"
                  strokeDasharray="1.8 2"
                />
                {/* Machined Dial Cap */}
                <circle
                  cx="20"
                  cy="20"
                  r="10.2"
                  fill="var(--color-paper)"
                  stroke="var(--color-ink)"
                  strokeWidth="1.5"
                />
                {/* Spring-Animated Pointer Needle */}
                <g
                  className="rotary-pointer"
                  style={{
                    transform: `rotate(${dialAngle}deg)`,
                    transformOrigin: "20px 20px",
                  }}
                >
                  <line
                    x1="20"
                    y1="20"
                    x2="20"
                    y2="11.6"
                    stroke="var(--color-accent)"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                  />
                </g>
                <circle cx="20" cy="20" r="1.8" fill="var(--color-ink)" />
              </svg>
            </button>

            <div className="min-w-0 flex-1 leading-tight">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-pixel text-sm font-bold text-ink truncate">
                  {activeVoice.name}
                </span>
                <span className="readout text-[11px] font-bold text-accent shrink-0">
                  {activeVoice.hue}°
                </span>
              </div>
              <p className="font-hand text-sm font-bold text-ink-2">
                click knob or pick ink ↓
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-3 p-3">
            {/* Polarity Rocker: Drafting Pad vs Dark Studio */}
            <div className="flex flex-col gap-1.5">
              <span className="readout text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Surface
              </span>
              <div
                role="radiogroup"
                aria-label="Color surface polarity"
                className="grid grid-cols-2 overflow-hidden rounded-[var(--radius-control)] border-[1.5px] border-ink divide-x divide-ink shadow-[var(--keycap-shadow-sm)]"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={mode === "light"}
                  onClick={() => onModeChange("light")}
                  className={cn(
                    "readout flex min-h-8 items-center justify-center gap-1.5 px-2 text-[11px] font-bold cursor-pointer transition-colors duration-[var(--dur-micro)]",
                    mode === "light"
                      ? "bg-ink text-paper"
                      : "bg-paper text-ink hover:bg-butter"
                  )}
                >
                  <Sun aria-hidden="true" className="size-3.5" />
                  <span>Pad</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={mode === "dark"}
                  onClick={() => onModeChange("dark")}
                  className={cn(
                    "readout flex min-h-8 items-center justify-center gap-1.5 px-2 text-[11px] font-bold cursor-pointer transition-colors duration-[var(--dur-micro)]",
                    mode === "dark"
                      ? "bg-ink text-paper"
                      : "bg-paper text-ink hover:bg-butter"
                  )}
                >
                  <Moon aria-hidden="true" className="size-3.5" />
                  <span>Studio</span>
                </button>
              </div>
            </div>

            {/* 6-Cartridge Ink Swatch Grid */}
            <div className="flex flex-col gap-1.5">
              <span className="readout text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Ink cartridge
              </span>
              <div
                role="radiogroup"
                aria-label="Accent color voice"
                className="grid grid-cols-2 gap-1.5"
              >
                {SPINE_VOICES.map((item) => {
                  const selected = item.id === voice;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => onVoiceChange(item.id)}
                      className={cn(
                        "detent-chip flex items-center justify-between gap-1.5 overflow-hidden rounded-[var(--radius-control)] border-ink pr-2 text-left cursor-pointer",
                        selected
                          ? "bg-ink text-paper"
                          : "bg-paper text-ink hover:bg-butter"
                      )}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          aria-hidden="true"
                          className="h-7 w-2 shrink-0 border-r border-ink/35"
                          style={{
                            backgroundColor: `var(--color-ch-${item.swatchKey})`,
                          }}
                        />
                        <span className="readout text-[11px] font-bold truncate">
                          {item.shortName}
                        </span>
                      </span>
                      {selected ? (
                        <Check
                          aria-hidden="true"
                          className="size-3 shrink-0 stroke-[2.75]"
                        />
                      ) : (
                        <span className="readout text-[10px] opacity-65 shrink-0">
                          {item.hue}°
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Micro Accent Rail */}
          <div className="flex items-center justify-between border-t border-rule bg-paper-2 px-3 py-1.5">
            <span className="readout text-[10px] text-muted-foreground">
              Scroll dial to spin voices
            </span>
            <span
              aria-hidden="true"
              className="h-2 w-8 rounded-[1px] border border-ink/40 bg-primary transition-colors duration-[var(--dur-short)]"
            />
          </div>
        </div>
      )}
    </div>
  );
}
