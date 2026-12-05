import * as React from "react";
import { cn } from "@/lib/utils";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  endAdornment?: React.ReactNode;
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = "text", endAdornment, ...props }, ref) => {
    if (endAdornment) {
      return (
        <div className="relative flex w-full items-center">
          <input
            type={type}
            ref={ref}
            className={cn(
              "detent-field flex min-h-9 w-full px-3 py-1.5 pr-10 text-sm placeholder:text-muted-foreground",
              className
            )}
            {...props}
          />
          <div className="pointer-events-none absolute right-2.5 flex items-center text-muted-foreground">
            {endAdornment}
          </div>
        </div>
      );
    }

    return (
      <input
        type={type}
        ref={ref}
        className={cn(
          "detent-field flex min-h-9 w-full px-3 py-1.5 text-sm placeholder:text-muted-foreground",
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

export { Input };
