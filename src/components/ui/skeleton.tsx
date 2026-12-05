import * as React from "react";
import { cn } from "@/lib/utils";

function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "detent-skeleton-hatch rounded-[var(--radius-control)] border border-rule/60",
        className
      )}
      {...props}
    />
  );
}

export { Skeleton };
