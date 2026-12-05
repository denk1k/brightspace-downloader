import * as React from "react";
import * as ProgressPrimitive from "@radix-ui/react-progress";
import { cn } from "@/lib/utils";

export interface ProgressProps
  extends React.ComponentPropsWithoutRef<typeof ProgressPrimitive.Root> {
  segmented?: boolean;
  rackSurface?: boolean;
}

const Progress = React.forwardRef<
  React.ElementRef<typeof ProgressPrimitive.Root>,
  ProgressProps
>(({ className, value = 0, segmented = false, rackSurface = false, ...props }, ref) => {
  const clamped = Math.max(0, Math.min(100, value ?? 0));

  if (segmented) {
    const activeCount = Math.round((clamped / 100) * 16);
    return (
      <ProgressPrimitive.Root
        ref={ref}
        value={clamped}
        className={cn("grid grid-cols-16 gap-1 h-3.5 w-full", className)}
        {...props}
      >
        {Array.from({ length: 16 }, (_, idx) => {
          const lit = idx < activeCount;
          return (
            <span
              key={idx}
              aria-hidden="true"
              style={{ ["--led-idx" as string]: idx }}
              className={cn(
                "rounded-[1px] transition-colors duration-[var(--dur-micro)]",
                lit
                  ? "bg-primary detent-led-on"
                  : rackSurface
                    ? "bg-rack-2 border border-rack-rule/70"
                    : "bg-paper-3"
              )}
            />
          );
        })}
      </ProgressPrimitive.Root>
    );
  }

  return (
    <ProgressPrimitive.Root
      ref={ref}
      value={clamped}
      className={cn(
        "relative h-2.5 w-full overflow-hidden rounded-[2px] border",
        rackSurface
          ? "border-rack-rule bg-rack-2"
          : "border-border bg-paper",
        className
      )}
      {...props}
    >
      <ProgressPrimitive.Indicator
        className="size-full flex-1 bg-primary transition-transform duration-[var(--dur-short)] ease-[var(--ease-out)]"
        style={{ transform: `translateX(-${100 - clamped}%)` }}
      />
    </ProgressPrimitive.Root>
  );
});
Progress.displayName = ProgressPrimitive.Root.displayName;

export { Progress };
