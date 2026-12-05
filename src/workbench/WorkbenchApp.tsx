import * as React from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FolderDown,
  FolderOpen,
  RefreshCw,
  Square,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { ModuleChecklist } from "@/components/ModuleChecklist";
import { ThemeDial } from "@/components/ThemeDial";
import {
  createTabFetchFallback,
  findBrightspaceTabs,
  inspectTab,
  loadExportJob,
  type CourseContext,
  type DiscoveredTab,
} from "@/lib/chromeBridge";
import {
  BrightspaceExporter,
  ExportCancelledError,
  type ExportEvent,
  type ExportStats,
  type ModuleSummary,
  type PickerWindow,
  type TocResponse,
} from "@/lib/exporter";
import {
  getRackSpineStyle,
  loadSavedFlatMode,
  loadSavedMaxFileSizeMB,
  saveFlatMode,
  saveMaxFileSizeMB,
  useDetentTheme,
} from "@/lib/theme";
import { cn, formatBytes } from "@/lib/utils";

type RunStatus = "idle" | "running" | "done" | "cancelled" | "error";

const EMPTY_STATS: ExportStats = {
  downloaded: 0,
  skippedLarge: 0,
  failed: 0,
  processedFiles: 0,
  totalFiles: 0,
  totalBytes: 0,
};

const SIZE_PRESETS = [
  { label: "25 MB", value: 25 },
  { label: "100 MB", value: 100 },
  { label: "250 MB", value: 250 },
  { label: "All", value: 0 },
];

export function WorkbenchApp() {
  const { mode, voice, voiceMeta, setMode, setVoice } = useDetentTheme();

  const [loadingJob, setLoadingJob] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [discoveredTabs, setDiscoveredTabs] = React.useState<DiscoveredTab[]>(
    []
  );

  const [context, setContext] = React.useState<CourseContext | null>(null);
  const [toc, setToc] = React.useState<TocResponse | null>(null);
  const [modules, setModules] = React.useState<ModuleSummary[]>([]);
  const [selectedIds, setSelectedIds] = React.useState<Set<number>>(new Set());
  const [maxFileSizeMB, setMaxFileSizeMB] = React.useState<string>("100");
  const [flat, setFlat] = React.useState<boolean>(false);

  const [runStatus, setRunStatus] = React.useState<RunStatus>("idle");
  const [statusMessage, setStatusMessage] = React.useState<string>(
    "Standby — choose a destination folder to begin."
  );
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [savedFolderName, setSavedFolderName] = React.useState<string | null>(
    null
  );
  const [stats, setStats] = React.useState<ExportStats>(EMPTY_STATS);
  const [events, setEvents] = React.useState<ExportEvent[]>([]);
  const [copiedLog, setCopiedLog] = React.useState(false);

  const abortRef = React.useRef<AbortController | null>(null);
  const logEndRef = React.useRef<HTMLDivElement | null>(null);

  const hydrateCourseData = React.useCallback(
    (
      nextContext: CourseContext,
      nextToc: TocResponse,
      initialSelected?: number[]
    ) => {
      const exporter = new BrightspaceExporter(
        nextContext.origin,
        nextContext.courseRoot
      );
      exporter.indexToc(nextToc, nextContext.orgUnitId, nextContext.courseRoot);

      const sorted = [...(nextToc.Modules || [])].sort(
        (a, b) => (a.SortOrder ?? 0) - (b.SortOrder ?? 0)
      );
      const summaries = sorted.map((m) => exporter.summarizeModule(m));

      setContext(nextContext);
      setToc(nextToc);
      setModules(summaries);

      if (initialSelected && initialSelected.length > 0) {
        const valid = new Set(summaries.map((m) => m.moduleId));
        const filtered = initialSelected.filter((id) => valid.has(id));
        setSelectedIds(
          new Set(
            filtered.length > 0 ? filtered : summaries.map((m) => m.moduleId)
          )
        );
      } else {
        setSelectedIds(new Set(summaries.map((m) => m.moduleId)));
      }
      setLoadError(null);
    },
    []
  );

  const loadFromTab = React.useCallback(
    async (tabId: number, knownUrl?: string) => {
      setLoadingJob(true);
      setLoadError(null);
      const res = await inspectTab(tabId, knownUrl);
      if (res.ok) {
        hydrateCourseData(res.context, res.toc);
      } else {
        setLoadError(res.message);
        const tabs = await findBrightspaceTabs();
        setDiscoveredTabs(tabs);
      }
      setLoadingJob(false);
    },
    [hydrateCourseData]
  );

  React.useEffect(() => {
    let active = true;

    async function bootstrap() {
      const params = new URLSearchParams(window.location.search);
      const jobId = params.get("job");
      const tabIdParam = Number(params.get("tabId") || 0);

      const [savedMb, savedFlat] = await Promise.all([
        loadSavedMaxFileSizeMB(),
        loadSavedFlatMode(),
      ]);
      if (active) {
        setMaxFileSizeMB(String(savedMb));
        setFlat(savedFlat);
      }

      if (jobId) {
        const job = await loadExportJob(jobId);
        if (job && active) {
          hydrateCourseData(job.context, job.toc, job.selectedModuleIds);
          setMaxFileSizeMB(String(job.maxFileSizeMB));
          if (typeof job.flat === "boolean") setFlat(job.flat);
          setLoadingJob(false);
          return;
        }
      }

      if (tabIdParam > 0 && active) {
        await loadFromTab(tabIdParam);
        return;
      }

      const tabs = await findBrightspaceTabs();
      if (!active) return;
      setDiscoveredTabs(tabs);
      if (tabs.length === 1) {
        await loadFromTab(tabs[0].tabId, tabs[0].url);
      } else {
        setLoadError(
          tabs.length > 1
            ? "Select one of your open Brightspace course tabs below."
            : "Open a Brightspace course tab in Chrome, then click the exporter icon."
        );
        setLoadingJob(false);
      }
    }

    void bootstrap();
    return () => {
      active = false;
    };
  }, [hydrateCourseData, loadFromTab]);

  // Keep transfer log scrolled to latest line during active export
  React.useEffect(() => {
    logEndRef.current?.scrollIntoView({ block: "nearest" });
  }, [events.length]);

  const selectedFileCount = React.useMemo(() => {
    if (!context || !toc) return 0;
    const exporter = new BrightspaceExporter(
      context.origin,
      context.courseRoot
    );
    exporter.indexToc(toc, context.orgUnitId, context.courseRoot);
    const chosen = (toc.Modules || []).filter((m) =>
      selectedIds.has(m.ModuleId)
    );
    return exporter.countFilesForExport(chosen, flat);
  }, [context, toc, selectedIds, flat]);

  const selectedSubCount = React.useMemo(
    () =>
      modules
        .filter((m) => selectedIds.has(m.moduleId))
        .reduce((sum, m) => sum + m.subModuleCount, 0),
    [modules, selectedIds]
  );

  const progressPercent = React.useMemo(() => {
    if (runStatus === "done") return 100;
    const total = stats.totalFiles || selectedFileCount;
    if (total <= 0) return runStatus === "running" ? 15 : 0;
    return Math.min(100, Math.round((stats.processedFiles / total) * 100));
  }, [runStatus, stats.processedFiles, stats.totalFiles, selectedFileCount]);

  const rackSpineStyle = getRackSpineStyle(voice);

  const handleToggleModule = (moduleId: number) => {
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

  const handleRefreshToc = async () => {
    if (!context || runStatus === "running") return;
    await loadFromTab(context.tabId, context.pageUrl);
  };

  const handleCancelExport = () => {
    abortRef.current?.abort();
  };

  const handleStartExport = async () => {
    if (!context || !toc || runStatus === "running") return;
    if (selectedIds.size === 0) {
      setErrorMessage("Select at least one module before exporting.");
      return;
    }

    const pickerWin = window as PickerWindow;
    if (typeof pickerWin.showDirectoryPicker !== "function") {
      setErrorMessage(
        "File System Access API (showDirectoryPicker) is unavailable in this browser."
      );
      return;
    }

    // Call showDirectoryPicker synchronously on direct click user gesture
    let dirHandle: FileSystemDirectoryHandle;
    try {
      dirHandle = await pickerWin.showDirectoryPicker({ mode: "readwrite" });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setErrorMessage(
        err instanceof Error
          ? `Folder picker error: ${err.message}`
          : "Could not access selected folder."
      );
      return;
    }

    const parsedMax = Math.max(0, Number(maxFileSizeMB) || 0);
    saveMaxFileSizeMB(parsedMax);
    saveFlatMode(flat);

    const controller = new AbortController();
    abortRef.current = controller;

    setRunStatus("running");
    setErrorMessage(null);
    setSavedFolderName(null);
    setEvents([]);
    setStats({
      ...EMPTY_STATS,
      totalFiles: selectedFileCount,
    });
    setStatusMessage("Starting course export...");

    const exporter = new BrightspaceExporter(context.origin, context.courseRoot);
    const tabFetchFallback = createTabFetchFallback(context.tabId);

    try {
      const { courseFolderName, stats: finalStats } =
        await exporter.exportToDirectory(dirHandle, toc, {
          orgUnitId: context.orgUnitId,
          courseTitle: context.courseTitle,
          courseRoot: context.courseRoot,
          selectedModuleIds: selectedIds,
          maxFileSizeMB: parsedMax,
          flat,
          signal: controller.signal,
          tabFetchFallback,
          onProgress: (msg) => setStatusMessage(msg),
          onEvent: (evt) => {
            setStats(evt.stats);
            setEvents((prev) => [...prev.slice(-399), evt]);
          },
        });

      setStats(finalStats);
      setSavedFolderName(courseFolderName);
      setRunStatus("done");
      setStatusMessage(
        `Done! Saved to "${courseFolderName}" — ${finalStats.downloaded} downloaded, ${finalStats.skippedLarge} skipped, ${finalStats.failed} failed.`
      );
    } catch (err) {
      if (err instanceof ExportCancelledError) {
        setRunStatus("cancelled");
        setStatusMessage(
          "Export cancelled. Already written files remain in the folder."
        );
      } else {
        const msg =
          err instanceof Error ? err.message : "Unexpected export error.";
        setRunStatus("error");
        setErrorMessage(msg);
        setStatusMessage(`Export failed: ${msg}`);
      }
    } finally {
      abortRef.current = null;
    }
  };

  const handleCopyLog = async () => {
    const text = events
      .map(
        (e) =>
          `[${e.timestamp}] ${e.kind.toUpperCase().padEnd(11)} ${e.message}${e.detail ? ` (${e.detail})` : ""}`
      )
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLog(true);
      window.setTimeout(() => setCopiedLog(false), 2000);
    } catch {
      /* clipboard unavailable */
    }
  };

  const eventTagStyle = (kind: ExportEvent["kind"]) => {
    switch (kind) {
      case "module":
        return "border-rack-rule bg-rack-2 text-rack-muted";
      case "downloading":
        return "border-rack-rule bg-transparent text-rack-muted";
      case "downloaded":
        return "border-gain/60 bg-gain/15 text-gain";
      case "skipped":
        return "border-warning/60 bg-warning/15 text-warning";
      case "failed":
      case "error":
        return "border-loss/60 bg-loss/15 text-loss";
      case "done":
        return "border-primary bg-primary text-primary-foreground";
    }
  };

  const eventTagLabel = (kind: ExportEvent["kind"]) => {
    switch (kind) {
      case "module":
        return "DIR";
      case "downloading":
        return "GET";
      case "downloaded":
        return "OK";
      case "skipped":
        return "SKIP";
      case "failed":
        return "ERR";
      case "error":
        return "FAIL";
      case "done":
        return "DONE";
    }
  };

  return (
    <div className="min-h-dvh text-ink">
      {/* Sticky Top Bench Ledger Rail */}
      <header className="bench-nav">
        <div className="mx-auto flex h-full max-w-[1160px] items-center justify-between gap-4 px-5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-baseline gap-2 whitespace-nowrap">
              <span className="wordmark text-xl text-ink">BRIGHTSPACE</span>
              <span className="font-hand text-xl font-bold text-accent -rotate-2 inline-block">
                export bench
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {context && (
              <Button
                variant="outline"
                size="sm"
                disabled={runStatus === "running" || loadingJob}
                onClick={handleRefreshToc}
              >
                <RefreshCw
                  aria-hidden="true"
                  className={cn(
                    "size-3.5",
                    loadingJob && "detent-spinner keep-motion"
                  )}
                />
                <span>Refresh ToC</span>
              </Button>
            )}
            <ThemeDial
              mode={mode}
              voice={voice}
              onModeChange={setMode}
              onVoiceChange={setVoice}
            />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1160px] px-5 py-7">
        {loadingJob ? (
          <div className="flex flex-col items-center justify-center gap-3 py-20">
            <Spinner className="size-6 text-accent" />
            <p className="readout text-sm text-ink-2">
              Loading course Table of Contents...
            </p>
          </div>
        ) : !context || !toc ? (
          <div className="mx-auto max-w-lg py-10 flex flex-col gap-5">
            <Empty
              title="No Brightspace course attached"
              description={
                loadError ||
                "Open a Brightspace course page in Chrome and click the extension icon to launch this Export Bench."
              }
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    const tabs = await findBrightspaceTabs();
                    setDiscoveredTabs(tabs);
                    if (tabs.length === 1) {
                      await loadFromTab(tabs[0].tabId, tabs[0].url);
                    }
                  }}
                >
                  <RefreshCw aria-hidden="true" className="size-3.5" />
                  <span>Scan open tabs</span>
                </Button>
              }
            />

            {discoveredTabs.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="readout text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Open Brightspace tabs ({discoveredTabs.length})
                </span>
                {discoveredTabs.map((tab) => (
                  <button
                    key={tab.tabId}
                    type="button"
                    onClick={() => loadFromTab(tab.tabId, tab.url)}
                    className="detent-key flex items-center justify-between gap-3 rounded-[var(--radius-control)] border-ink bg-paper px-4 py-3 text-left cursor-pointer hover:bg-butter"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-ink truncate">
                        {tab.title}
                      </div>
                      <div className="readout text-[11px] text-muted-foreground truncate">
                        {tab.url}
                      </div>
                    </div>
                    <FolderOpen
                      aria-hidden="true"
                      className="size-4 shrink-0 text-accent"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-7 items-start">
            {/* LEFT COLUMN: Drafting-Pad Course & Module Controls */}
            <section className="flex flex-col gap-4">
              {/* Course Heading */}
              <div className="flex flex-col gap-1">
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold leading-tight tracking-tight text-ink">
                  {context.courseTitle}
                </h1>
              </div>

              {/* Alpha-Arena Style Boxed Ledger */}
              <dl className="grid grid-cols-3 border-[1.5px] border-ink bg-paper divide-x divide-ink shadow-[var(--keycap-shadow-sm)] text-xs rounded-[var(--radius-card)] overflow-hidden">
                <div className="px-3 py-2.5">
                  <dt className="readout text-[10px] text-muted-foreground">
                    ORG UNIT
                  </dt>
                  <dd className="font-pixel mt-0.5 text-sm font-bold text-ink">
                    {context.orgUnitId}
                  </dd>
                </div>
                <div className="px-3 py-2.5">
                  <dt className="readout text-[10px] text-muted-foreground">
                    FILES QUEUED
                  </dt>
                  <dd className="readout mt-0.5 text-sm font-bold text-accent">
                    {selectedFileCount}
                  </dd>
                </div>
                <div className="px-3 py-2.5">
                  <dt className="readout text-[10px] text-muted-foreground">
                    {flat ? "LAYOUT" : "SUBFOLDERS"}
                  </dt>
                  <dd className="readout mt-0.5 text-sm font-bold text-ink">
                    {flat ? "FLAT (1 DIR)" : selectedIds.size + selectedSubCount}
                  </dd>
                </div>
              </dl>

              {/* Module Checklist */}
              <ModuleChecklist
                modules={modules}
                selectedIds={selectedIds}
                onToggle={handleToggleModule}
                onSelectAll={() =>
                  setSelectedIds(new Set(modules.map((m) => m.moduleId)))
                }
                onSelectNone={() => setSelectedIds(new Set())}
                disabled={runStatus === "running"}
                maxHeightClass="h-[260px]"
              />

              {/* Max File Size Card */}
              <div className="flex flex-col gap-2.5 rounded-[var(--radius-card)] border-[1.5px] border-ink bg-paper p-3.5 shadow-[var(--keycap-shadow-sm)]">
                <div className="flex items-center justify-between gap-3">
                  <label
                    htmlFor="bench-max-size"
                    className="flex flex-col leading-tight cursor-pointer"
                  >
                    <span className="text-sm font-bold text-ink">
                      Max file size cap
                    </span>
                    <span className="readout text-[11px] text-muted-foreground">
                      Larger files are logged in README.md · 0 = all
                    </span>
                  </label>
                  <div className="w-28 shrink-0">
                    <Input
                      id="bench-max-size"
                      type="number"
                      min={0}
                      step={10}
                      disabled={runStatus === "running"}
                      value={maxFileSizeMB}
                      onChange={(e) => handleMaxSizeChange(e.target.value)}
                      endAdornment={
                        <span className="readout text-xs font-bold">MB</span>
                      }
                      className="readout text-sm font-bold"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {SIZE_PRESETS.map((preset) => {
                    const active = Number(maxFileSizeMB) === preset.value;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        disabled={runStatus === "running"}
                        onClick={() =>
                          handleMaxSizeChange(String(preset.value))
                        }
                        className={cn(
                          "detent-chip readout rounded-[var(--radius-control)] border-ink px-2.5 py-0.5 text-[11px] font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed",
                          active
                            ? "bg-ink text-paper"
                            : "bg-paper-2 text-ink hover:bg-butter"
                        )}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <Separator className="my-0.5" />

                <label
                  className={cn(
                    "flex items-center gap-2.5 select-none",
                    runStatus === "running"
                      ? "cursor-not-allowed opacity-55"
                      : "cursor-pointer"
                  )}
                >
                  <Checkbox
                    checked={flat}
                    disabled={runStatus === "running"}
                    onCheckedChange={(val) => handleFlatChange(Boolean(val))}
                  />
                  <div className="flex flex-col leading-tight">
                    <span className="text-sm font-bold text-ink">
                      Single folder (no subfolders)
                    </span>
                    <span className="readout text-[11px] text-muted-foreground">
                      Combined README.md · deduplicates repeated files
                    </span>
                  </div>
                </label>
              </div>

              {errorMessage && (
                <Alert variant="destructive">
                  <AlertTriangle aria-hidden="true" />
                  <AlertTitle>Export interrupted</AlertTitle>
                  <AlertDescription>{errorMessage}</AlertDescription>
                </Alert>
              )}

              {/* Primary Export / Cancel Action */}
              {runStatus === "running" ? (
                <Button
                  variant="destructive"
                  size="lg"
                  onClick={handleCancelExport}
                  className="w-full"
                >
                  <Square aria-hidden="true" className="size-4 fill-current" />
                  <span>Cancel Export</span>
                </Button>
              ) : (
                <Button
                  size="lg"
                  disabled={selectedIds.size === 0 || modules.length === 0}
                  onClick={handleStartExport}
                  className="w-full"
                >
                  <FolderDown aria-hidden="true" className="size-4" />
                  <span>
                    {runStatus === "done"
                      ? "Choose Folder & Export Again"
                      : "Choose Folder & Start Export"}
                  </span>
                </Button>
              )}
            </section>

            {/* RIGHT COLUMN: Matte Goodhertz Studio Rack Transfer Monitor */}
            <section
              aria-label="Export transfer studio rack"
              className="flex flex-col gap-3"
            >
              {/* Matte Dark Hardware Rack */}
              <div className="studio-rack overflow-hidden rounded-[var(--radius-card)]">
                <div className="grid grid-cols-[minmax(0,1fr)_8px]">
                  {/* Left Dark Hardware Faceplate */}
                  <div className="relative flex min-w-0 flex-col">
                    {/* Subtle Giant Caveat Brush Watermark */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none select-none absolute inset-x-0 top-14 flex items-center justify-center overflow-hidden opacity-[0.06]"
                    >
                      <span className="font-hand text-[8.5rem] font-bold leading-none text-rack-ink -rotate-6">
                        {voiceMeta.watermark}
                      </span>
                    </div>

                    {/* Transfer Progress LED Meter Bay */}
                    <div className="relative z-10 flex flex-col gap-2.5 border-b border-rack-rule p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="readout italic text-xs font-bold tracking-wider text-rack-ink/90">
                          TRANSFER METER
                        </span>
                        <div className="flex items-center gap-2.5 readout text-xs">
                          <span className="text-rack-muted">
                            {formatBytes(stats.totalBytes)}
                          </span>
                          <span className="font-bold text-rack-ink">
                            {progressPercent}%
                          </span>
                        </div>
                      </div>

                      <Progress
                        segmented
                        rackSurface
                        value={progressPercent}
                        aria-label="Export progress"
                      />

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <p className="readout text-[11px] text-rack-muted truncate">
                          {statusMessage}
                        </p>
                        {runStatus === "running" && (
                          <Spinner className="size-3.5 text-primary shrink-0" />
                        )}
                      </div>
                    </div>

                    {/* 3-Column Studio Telemetry Readout Counters */}
                    <dl className="relative z-10 grid grid-cols-3 divide-x divide-rack-rule border-b border-rack-rule bg-rack-2/60">
                      <div className="px-3.5 py-3">
                        <dt className="readout text-[10px] font-bold text-rack-muted">
                          DOWNLOADED
                        </dt>
                        <dd
                          className={cn(
                            "readout mt-0.5 text-xl font-bold",
                            stats.downloaded > 0
                              ? "text-gain"
                              : "text-rack-ink"
                          )}
                        >
                          {stats.downloaded}
                        </dd>
                      </div>
                      <div className="px-3.5 py-3">
                        <dt className="readout text-[10px] font-bold text-rack-muted">
                          SKIPPED (&gt;MB)
                        </dt>
                        <dd
                          className={cn(
                            "readout mt-0.5 text-xl font-bold",
                            stats.skippedLarge > 0
                              ? "text-warning"
                              : "text-rack-ink"
                          )}
                        >
                          {stats.skippedLarge}
                        </dd>
                      </div>
                      <div className="px-3.5 py-3">
                        <dt className="readout text-[10px] font-bold text-rack-muted">
                          FAILED
                        </dt>
                        <dd
                          className={cn(
                            "readout mt-0.5 text-xl font-bold",
                            stats.failed > 0 ? "text-loss" : "text-rack-ink"
                          )}
                        >
                          {stats.failed}
                        </dd>
                      </div>
                    </dl>

                    {/* Live Transfer Activity Feed */}
                    <div className="relative z-10 flex flex-col">
                      <div className="flex items-center justify-between gap-2 border-b border-rack-rule bg-rack-2 px-3.5 py-2">
                        <span className="readout text-[11px] font-bold text-rack-muted uppercase tracking-wider">
                          ACTIVITY TAPE ({events.length})
                        </span>
                        <button
                          type="button"
                          disabled={events.length === 0}
                          onClick={handleCopyLog}
                          className="readout inline-flex items-center gap-1 rounded-[2px] border border-rack-rule px-2 py-0.5 text-[10px] font-bold text-rack-muted cursor-pointer hover:border-rack-muted hover:text-rack-ink disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {copiedLog ? (
                            <>
                              <Check aria-hidden="true" className="size-3" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy aria-hidden="true" className="size-3" />
                              <span>Copy log</span>
                            </>
                          )}
                        </button>
                      </div>

                      <ScrollArea rackSurface className="h-[310px]">
                        {events.length === 0 ? (
                          <div className="flex h-[310px] flex-col items-center justify-center gap-2 px-6 text-center">
                            <span className="gaffer-tape rounded-[1px] px-2.5 py-0.5 text-base font-bold -rotate-1">
                              awaiting folder...
                            </span>
                            <p className="readout text-[11px] text-rack-muted max-w-[34ch]">
                              Click &ldquo;Choose Folder &amp; Start Export&rdquo;
                              to stream files directly into a structured local
                              directory.
                            </p>
                          </div>
                        ) : (
                          <ol className="divide-y divide-rack-rule/60 px-3 py-1.5">
                            {events.map((evt) => (
                              <li
                                key={evt.id}
                                className="flex items-start gap-2 py-1.5 text-[11px] leading-snug"
                              >
                                <span className="readout shrink-0 text-[10px] text-rack-muted pt-0.5">
                                  {evt.timestamp}
                                </span>
                                <span
                                  className={cn(
                                    "readout shrink-0 rounded-[2px] border px-1.5 py-0 text-[10px] font-bold",
                                    eventTagStyle(evt.kind)
                                  )}
                                >
                                  {eventTagLabel(evt.kind)}
                                </span>
                                <span className="min-w-0 flex-1 text-rack-ink/95 break-words">
                                  {evt.message}
                                  {evt.detail && (
                                    <span className="readout ml-1.5 text-[10px] text-rack-muted">
                                      [{evt.detail}]
                                    </span>
                                  )}
                                </span>
                              </li>
                            ))}
                            <div ref={logEndRef} />
                          </ol>
                        )}
                      </ScrollArea>
                    </div>
                  </div>

                  {/* Thin Chromatic Accent Strip */}
                  <div
                    aria-hidden="true"
                    style={rackSpineStyle}
                    className="border-l border-rack-rule transition-colors duration-[var(--dur-short)]"
                  />
                </div>

                {/* Colored Bottom Status Rail */}
                <div
                  style={rackSpineStyle}
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-rack-rule px-3.5 py-2 text-xs font-bold"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {savedFolderName ? (
                      <>
                        <CheckCircle2
                          aria-hidden="true"
                          className="size-3.5 shrink-0"
                        />
                        <span className="truncate">
                          Saved to &ldquo;{savedFolderName}&rdquo;!
                        </span>
                      </>
                    ) : (
                      <span className="readout text-[11px] opacity-90 truncate">
                        {flat
                          ? "Single folder · combined README.md & course_export.json"
                          : "Numbered folders · README.md & course_export.json"}
                      </span>
                    )}
                  </div>
                  <span className="readout text-xs shrink-0">
                    {`${stats.processedFiles} / ${stats.totalFiles || selectedFileCount} files`}
                  </span>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
