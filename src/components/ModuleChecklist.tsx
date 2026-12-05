import * as React from "react";
import { Folder, FileText, Link2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { ModuleSummary } from "@/lib/exporter";
import { cn } from "@/lib/utils";

interface ModuleChecklistProps {
  modules: ModuleSummary[];
  selectedIds: Set<number>;
  onToggle: (moduleId: number) => void;
  onSelectAll: () => void;
  onSelectNone: () => void;
  disabled?: boolean;
  maxHeightClass?: string;
}

export function ModuleChecklist({
  modules,
  selectedIds,
  onToggle,
  onSelectAll,
  onSelectNone,
  disabled = false,
  maxHeightClass = "h-[210px]",
}: ModuleChecklistProps) {
  const allSelected =
    modules.length > 0 && modules.every((m) => selectedIds.has(m.moduleId));
  const noneSelected = selectedIds.size === 0;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="readout text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          Modules ({selectedIds.size}/{modules.length})
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={disabled || allSelected}
            onClick={onSelectAll}
            className={cn(
              "detent-chip readout rounded-[var(--radius-control)] border-ink px-2 py-0.5 text-[11px] font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed",
              allSelected
                ? "bg-ink text-paper"
                : "bg-paper text-ink hover:bg-butter"
            )}
          >
            All
          </button>
          <button
            type="button"
            disabled={disabled || noneSelected}
            onClick={onSelectNone}
            className={cn(
              "detent-chip readout rounded-[var(--radius-control)] border-ink px-2 py-0.5 text-[11px] font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed",
              noneSelected
                ? "bg-ink text-paper"
                : "bg-paper text-ink hover:bg-butter"
            )}
          >
            None
          </button>
        </div>
      </div>

      <ScrollArea
        className={cn(
          "rounded-[var(--radius-card)] border-[1.5px] border-ink bg-paper",
          maxHeightClass
        )}
      >
        <div className="divide-y divide-rule">
          {modules.map((mod, idx) => {
            const checked = selectedIds.has(mod.moduleId);
            const prefix = String(idx + 1).padStart(2, "0");
            return (
              <label
                key={mod.moduleId}
                className={cn(
                  "flex items-start gap-2.5 px-3 py-2.5 cursor-pointer transition-colors duration-[var(--dur-micro)] select-none",
                  checked ? "bg-paper" : "bg-paper-2/60 opacity-75",
                  !disabled && "hover:bg-butter/60",
                  disabled && "cursor-not-allowed opacity-60"
                )}
              >
                <Checkbox
                  checked={checked}
                  disabled={disabled}
                  onCheckedChange={() => onToggle(mod.moduleId)}
                  className="mt-0.5"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-1.5">
                    <span className="readout text-[11px] font-bold text-muted-foreground shrink-0">
                      {prefix}
                    </span>
                    <span className="text-sm font-medium text-ink leading-snug break-words">
                      {mod.title}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2.5 readout text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <FileText aria-hidden="true" className="size-3" />
                      {mod.fileCount} {mod.fileCount === 1 ? "file" : "files"}
                    </span>
                    {mod.subModuleCount > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <Folder aria-hidden="true" className="size-3" />
                        {mod.subModuleCount} sub
                      </span>
                    )}
                    {mod.externalLinkCount > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <Link2 aria-hidden="true" className="size-3" />
                        {mod.externalLinkCount} ext
                      </span>
                    )}
                  </div>
                </div>
              </label>
            );
          })}
        </div>
      </ScrollArea>
    </div>
  );
}
