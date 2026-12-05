import * as React from "react";
import * as ScrollAreaPrimitive from "@radix-ui/react-scroll-area";
import { cn } from "@/lib/utils";

export function ScrollArea({
  className,
  children,
  rackSurface = false,
  ...props
}: React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.Root> & {
  rackSurface?: boolean;
}) {
  return (
    <ScrollAreaPrimitive.Root
      className={cn("relative overflow-hidden", className)}
      {...props}
    >
      <ScrollAreaPrimitive.Viewport className="size-full rounded-[inherit]">
        {children}
      </ScrollAreaPrimitive.Viewport>
      <ScrollBar rackSurface={rackSurface} />
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  );
}

export function ScrollBar({
  className,
  orientation = "vertical",
  rackSurface = false,
  ...props
}: React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.ScrollAreaScrollbar> & {
  rackSurface?: boolean;
}) {
  return (
    <ScrollAreaPrimitive.ScrollAreaScrollbar
      orientation={orientation}
      className={cn(
        "flex touch-none select-none p-0.5 transition-colors duration-[var(--dur-micro)]",
        orientation === "vertical"
          ? cn(
              "h-full w-2.5 border-l",
              rackSurface ? "border-rack-rule" : "border-rule"
            )
          : cn(
              "h-2.5 flex-col border-t",
              rackSurface ? "border-rack-rule" : "border-rule"
            ),
        className
      )}
      {...props}
    >
      <ScrollAreaPrimitive.ScrollAreaThumb
        className={cn(
          "relative flex-1 rounded-[2px]",
          rackSurface ? "bg-rack-muted/60" : "bg-rule-2"
        )}
      />
    </ScrollAreaPrimitive.ScrollAreaScrollbar>
  );
}
