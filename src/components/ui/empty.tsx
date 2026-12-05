import * as React from "react";
import { cn } from "@/lib/utils";

export interface EmptyProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function Empty({
  title,
  description,
  action,
  className,
  ...props
}: EmptyProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-start gap-2 rounded-[var(--radius-card)] border-[1.5px] border-dashed border-rule-2 bg-paper px-4 py-5",
        className
      )}
      {...props}
    >
      <p className="font-display text-md font-bold text-ink">{title}</p>
      <p className="text-xs text-ink-2 leading-relaxed">{description}</p>
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}
