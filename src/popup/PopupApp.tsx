import * as React from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  FolderDown,
  Palette,
  RefreshCw,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { ModeToggle } from "@/components/ModeToggle";
import { ModuleChecklist } from "@/components/ModuleChecklist";
import { VoiceStrip } from "@/components/VoiceStrip";
import {
  findBrightspaceTabs,
  inspectActiveTab,
  inspectTab,
  openWorkbenchWithJob,
  type CourseContext,
  type DiscoveredTab,
  type InspectTabResult,
} from "@/lib/chromeBridge";
import {
  BrightspaceExporter,
  type ModuleSummary,
  type TocResponse,
} from "@/lib/exporter";
import {
  loadSavedFlatMode,
  loadSavedMaxFileSizeMB,
  saveFlatMode,
  saveMaxFileSizeMB,
  useDetentTheme,
} from "@/lib/theme";

type PopupState =
  | { kind: "loading" }
  | {
      kind: "error";
      reason: string;
      message: string;
      discoveredTabs: DiscoveredTab[];
    }
  | {
      kind: "ready";
      context: CourseContext;
      toc: TocResponse;
      modules: ModuleSummary[];
    };

export function PopupApp() {
  const { mode, voice, voiceMeta, toggleMode, setVoice, cycleVoice } =
    useDetentTheme();

  const [state, setState] = React.useState<PopupState>({ kind: "loading" });
  const [selectedIds, setSelectedIds] = React.useState<Set<number>>(new Set());
  const [maxFileSizeMB, setMaxFileSizeMB] = React.useState<string>("100");
  const [flat, setFlat] = React.useState<boolean>(false);
  const [launching, setLaunching] = React.useState(false);
  const [launchError, setLaunchError] = React.useState<string | null>(null);

  React.useEffect(() => {
    loadSavedMaxFileSizeMB().then((val) => setMaxFileSizeMB(String(val)));
    loadSavedFlatMode().then((val) => setFlat(val));
  }, []);

  const applyInspectionResult = React.useCallback(
    async (res: InspectTabResult) => {
      if (!res.ok) {
        const discoveredTabs = await findBrightspaceTabs();
        setState({
          kind: "error",
          reason: res.reason,
          message: res.message,
          discoveredTabs,
        });
        return;
      }

      const exporter = new BrightspaceExporter(
        res.context.origin,
        res.context.courseRoot
      );
      exporter.indexToc(res.toc, res.context.orgUnitId, res.context.courseRoot);

      const sorted = [...(res.toc.Modules || [])].sort(
        (a, b) => (a.SortOrder ?? 0) - (b.SortOrder ?? 0)
      );
      const modules = sorted.map((m) => exporter.summarizeModule(m));

      setSelectedIds(new Set(modules.map((m) => m.moduleId)));
      setState({
        kind: "ready",
        context: res.context,
        toc: res.toc,
        modules,
      });
    },
    []
  );

  const scanActive = React.useCallback(async () => {
    setLaunchError(null);
    setState({ kind: "loading" });
    const res = await inspectActiveTab();
    await applyInspectionResult(res);
  }, [applyInspectionResult]);

  const scanSpecificTab = React.useCallback(
    async (tab: DiscoveredTab) => {
      setLaunchError(null);
      setState({ kind: "loading" });
      const res = await inspectTab(tab.tabId, tab.url);
      await applyInspectionResult(res);
    },
    [applyInspectionResult]
  );

  React.useEffect(() => {
    void scanActive();
  }, [scanActive]);

  const handleToggleModule = (moduleId: number) => {
    setLaunchError(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(moduleId)) {
        next.delete(moduleId);
      } else {
        next.add(moduleId);
      }
      return next;
    });
  };

  const handleSelectAll = () => {
    if (state.kind !== "ready") return;
    setLaunchError(null);
    setSelectedIds(new Set(state.modules.map((m) => m.moduleId)));
  };

  const handleSelectNone = () => {
    setSelectedIds(new Set());
  };

  const handleMaxSizeChange = (raw: string) => {
    setMaxFileSizeMB(raw);
    const parsed = Number(raw);
    if (raw !== "" && Number.isFinite(parsed) && parsed >= 0) {
      saveMaxFileSizeMB(parsed);
    }
  };

  const handleFlatChange = (checked: boolean) => {
    setFlat(checked);
    saveFlatMode(checked);
  };

  const selectedFileCount = React.useMemo(() => {
    if (state.kind !== "ready") return 0;
    const exporter = new BrightspaceExporter(
      state.context.origin,
      state.context.courseRoot
    );
    exporter.indexToc(
      state.toc,
      state.context.orgUnitId,
      state.context.courseRoot
    );
    const chosen = (state.toc.Modules || []).filter((m) =>
      selectedIds.has(m.ModuleId)
    );
    return exporter.countFilesForExport(chosen, flat);
  }, [state, selectedIds, flat]);

  const handleOpenWorkbench = async () => {
    if (state.kind !== "ready") return;
    if (selectedIds.size === 0) {
      setLaunchError("Select at least one module to export.");
      return;
    }

    const parsedMax = Math.max(0, Number(maxFileSizeMB) || 0);
    saveMaxFileSizeMB(parsedMax);
    saveFlatMode(flat);
    setLaunching(true);
    setLaunchError(null);

    try {
      const jobId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      await openWorkbenchWithJob({
        jobId,
        createdAt: Date.now(),
        context: state.context,
        toc: state.toc,
        selectedModuleIds: Array.from(selectedIds),
        maxFileSizeMB: parsedMax,
        flat,
      });
    } catch (err) {
      setLaunchError(
        err instanceof Error ? err.message : "Failed to open Export Bench."
      );
      setLaunching(false);
    }
  };

  const spineStatus =
    state.kind === "ready"
      ? `OU ${state.context.orgUnitId}`
      : state.kind === "loading"
        ? "SCANNING"
        : "STANDBY";

  return (
    <div className="popup-body grid grid-cols-[minmax(0,1fr)_44px] text-ink">
      {/* Main Drafting-Pad Column */}
      <div className="flex min-w-0 flex-col gap-3 p-3.5">
        {/* Top Ledger Header */}
        <header className="flex items-center justify-between gap-2 border-b-[1.5px] border-ink pb-2.5">
          <div className="flex items-baseline gap-1.5 min-w-0">
            <span className="wordmark text-lg leading-none text-ink tracking-tight">
              BRIGHTSPACE
            </span>
            <span className="font-hand text-lg font-bold text-accent -rotate-2 inline-block leading-none">
              exporter
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              variant="outline"
              size="icon"
              onClick={scanActive}
              disabled={state.kind === "loading"}
              aria-label="Rescan active tab"
              title="Rescan active tab"
              className="size-8"
            >
              <RefreshCw
                aria-hidden="true"
                className={
                  state.kind === "loading"
                    ? "size-3.5 detent-spinner keep-motion"
                    : "size-3.5"
                }
              />
            </Button>
            <ModeToggle mode={mode} onToggle={toggleMode} className="min-h-8" />
          </div>
        </header>

        {/* Compact 6-Cartridge Voice Switcher */}
        <VoiceStrip voice={voice} onChange={setVoice} compact />

        {/* Body States */}
        {state.kind === "loading" && (
          <div className="flex flex-col gap-3 py-2">
            <div className="flex items-center gap-2 readout text-xs text-ink-2">
              <Spinner />
              <span>Reading course context &amp; Table of Contents...</span>
            </div>
            <Skeleton className="h-16 w-full" />
            <div className="flex flex-col gap-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          </div>
        )}

        {state.kind === "error" && (
          <div className="flex flex-col gap-3">
            <Empty
              title={
                state.reason === "toc_error"
                  ? "Could not load course ToC"
                  : "No Brightspace course detected"
              }
              description={state.message}
              action={
                <Button variant="outline" size="sm" onClick={scanActive}>
                  <RefreshCw aria-hidden="true" className="size-3.5" />
                  <span>Rescan tab</span>
                </Button>
              }
            />

            {state.discoveredTabs.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <span className="readout text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Open Brightspace tabs ({state.discoveredTabs.length})
                </span>
                <div className="flex flex-col gap-1.5">
                  {state.discoveredTabs.slice(0, 4).map((tab) => (
                    <button
                      key={tab.tabId}
                      type="button"
                      onClick={() => scanSpecificTab(tab)}
                      className="detent-key flex items-center justify-between gap-2 rounded-[var(--radius-control)] border-ink bg-paper px-3 py-2 text-left cursor-pointer hover:bg-butter"
                    >
                      <span className="truncate text-xs font-semibold text-ink">
                        {tab.title}
                      </span>
                      <ArrowUpRight
                        aria-hidden="true"
                        className="size-3.5 shrink-0 text-accent"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {state.kind === "ready" && (
          <>
            {/* Course Metadata Boxed Ledger */}
            <div className="rounded-[var(--radius-card)] border-[1.5px] border-ink bg-paper shadow-[var(--keycap-shadow-sm)] overflow-hidden">
              <div className="px-3 py-2.5 border-b border-ink bg-paper-2/60">
                <div className="flex items-start justify-between gap-2">
                  <h1 className="font-display text-base font-extrabold leading-snug text-ink line-clamp-2">
                    {state.context.courseTitle}
                  </h1>
                  <Badge variant="secondary" className="shrink-0 text-[10px]">
                    OU {state.context.orgUnitId}
                  </Badge>
                </div>
              </div>
              <dl className="grid grid-cols-2 divide-x divide-ink text-xs">
                <div className="px-3 py-2">
                  <dt className="readout text-[10px] text-muted-foreground">
                    MODULES
                  </dt>
                  <dd className="readout mt-0.5 text-sm font-bold text-ink">
                    {selectedIds.size} / {state.modules.length}
                  </dd>
                </div>
                <div className="px-3 py-2">
                  <dt className="readout text-[10px] text-muted-foreground">
                    QUEUED FILES
                  </dt>
                  <dd className="readout mt-0.5 text-sm font-bold text-accent">
                    {selectedFileCount}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Module Checklist */}
            {state.modules.length > 0 ? (
              <ModuleChecklist
                modules={state.modules}
                selectedIds={selectedIds}
                onToggle={handleToggleModule}
                onSelectAll={handleSelectAll}
                onSelectNone={handleSelectNone}
                maxHeightClass="h-[196px]"
              />
            ) : (
              <Empty
                title="No content modules found"
                description="This Brightspace course returned an empty Table of Contents."
              />
            )}

            {/* Export Options: Max File Size + Single Folder */}
            <div className="rounded-[var(--radius-control)] border-[1.5px] border-ink bg-paper-2 divide-y divide-rule">
              <div className="flex items-center justify-between gap-3 px-3 py-2">
                <label
                  htmlFor="popup-max-size"
                  className="flex flex-col leading-tight cursor-pointer"
                >
                  <span className="text-xs font-bold text-ink">
                    Max file size
                  </span>
                  <span className="readout text-[10px] text-muted-foreground">
                    0 = download all sizes
                  </span>
                </label>
                <div className="w-28">
                  <Input
                    id="popup-max-size"
                    type="number"
                    min={0}
                    step={10}
                    value={maxFileSizeMB}
                    onChange={(e) => handleMaxSizeChange(e.target.value)}
                    endAdornment={
                      <span className="readout text-[11px] font-bold">MB</span>
                    }
                    className="readout min-h-8 text-xs font-bold"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 px-3 py-2 cursor-pointer select-none hover:bg-butter/50 transition-colors duration-[var(--dur-micro)]">
                <Checkbox
                  checked={flat}
                  onCheckedChange={(val) => handleFlatChange(Boolean(val))}
                />
                <div className="flex flex-col leading-tight">
                  <span className="text-xs font-bold text-ink">
                    Single folder (no subfolders)
                  </span>
                  <span className="readout text-[10px] text-muted-foreground">
                    Combined README.md · deduplicates files
                  </span>
                </div>
              </label>
            </div>

            {launchError && (
              <Alert variant="destructive">
                <AlertTriangle aria-hidden="true" />
                <AlertTitle>Selection required</AlertTitle>
                <AlertDescription>{launchError}</AlertDescription>
              </Alert>
            )}

            {/* Launch Export Bench CTA */}
            <div className="flex flex-col gap-1.5">
              <Button
                size="lg"
                loading={launching}
                disabled={state.modules.length === 0 || selectedIds.size === 0}
                onClick={handleOpenWorkbench}
                className="w-full"
              >
                <FolderDown aria-hidden="true" className="size-4" />
                <span>Choose Folder &amp; Export</span>
                <ArrowUpRight aria-hidden="true" className="size-4" />
              </Button>
              <p className="readout text-center text-[10px] text-muted-foreground">
                Opens the Export Bench tab so Chrome&apos;s folder picker stays active.
              </p>
            </div>
          </>
        )}
      </div>

      {/* 44px Goodhertz Chromatic Spine */}
      <aside
        aria-label="Detent chromatic spine"
        className="flex flex-col items-center justify-between border-l-[1.5px] border-ink bg-primary px-1 py-3 text-primary-foreground select-none transition-colors duration-[var(--dur-short)]"
      >
        <div className="flex flex-col items-center text-center leading-none">
          <span className="font-pixel text-sm font-bold tracking-tight">BS</span>
          <span className="readout mt-0.5 text-[9px] font-bold opacity-85">
            EXP
          </span>
        </div>

        <span
          className="readout text-[10px] font-bold tracking-widest uppercase opacity-90"
          style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
        >
          {spineStatus}
        </span>

        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={cycleVoice}
            title={`Voice: ${voiceMeta.name} (${voiceMeta.hue}°). Click to cycle.`}
            aria-label={`Cycle chromatic voice. Current: ${voiceMeta.name}`}
            className="flex size-7 items-center justify-center rounded-full border border-current/45 bg-transparent text-current cursor-pointer hover:bg-current/15 focus-visible:outline-2 focus-visible:outline-current"
          >
            <Palette aria-hidden="true" className="size-3.5" />
          </button>
          <span className="font-hand text-lg font-bold leading-none">Dt!</span>
        </div>
      </aside>
    </div>
  );
}
