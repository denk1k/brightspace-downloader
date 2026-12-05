import { SPINE_VOICES, type VoiceId } from "@/lib/theme";
import { cn } from "@/lib/utils";

interface VoiceStripProps {
  voice: VoiceId;
  onChange: (voice: VoiceId) => void;
  compact?: boolean;
  className?: string;
}

export function VoiceStrip({
  voice,
  onChange,
  compact = false,
  className,
}: VoiceStripProps) {
  return (
    <div
      role="radiogroup"
      aria-label="Choose Detent chromatic spine voice"
      className={cn(
        "grid grid-cols-6 border-[1.5px] border-ink bg-paper divide-x divide-ink rounded-[var(--radius-control)] overflow-hidden shadow-[var(--keycap-shadow-sm)]",
        className
      )}
    >
      {SPINE_VOICES.map((item) => {
        const selected = item.id === voice;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={selected}
            title={`${item.name} (${item.hue}°)`}
            onClick={() => onChange(item.id)}
            className={cn(
              "readout flex items-center justify-center gap-1 font-bold cursor-pointer transition-colors duration-[var(--dur-micro)] focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2",
              compact ? "min-h-7 px-1 text-[10px]" : "min-h-8 px-1.5 text-[11px]",
              selected
                ? "bg-ink text-paper"
                : "bg-paper text-ink hover:bg-butter"
            )}
          >
            <span
              aria-hidden="true"
              className="size-2 rounded-[1px] shrink-0 border border-current/25"
              style={{ backgroundColor: `var(--color-ch-${item.swatchKey})` }}
            />
            <span className="truncate">{item.shortName}</span>
          </button>
        );
      })}
    </div>
  );
}
