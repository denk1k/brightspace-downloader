// Core Brightspace Course Exporter engine — faithfully ported from the user script
// with structured progress events, accurate pre-counting, abort support, and
// optional same-origin tab fallback for authenticated file downloads.

export interface TocDescription {
  Text?: string | null;
  Html?: string | null;
}

export interface TocTopic {
  TopicId?: number;
  Title?: string;
  Url?: string | null;
  IsBroken?: boolean;
  SortOrder?: number;
  ActivityId?: string | null;
}

export interface TocModule {
  ModuleId: number;
  Title: string;
  SortOrder?: number;
  DefaultPath?: string | null;
  ActivityId?: string | null;
  LastModifiedDate?: string | null;
  Description?: TocDescription | null;
  Topics?: TocTopic[];
  Modules?: TocModule[];
}

export interface TocResponse {
  Modules?: TocModule[];
}

export interface ExtractedLink {
  href: string;
  label: string;
}

export type ResolvedLink =
  | { kind: "ignore" }
  | { kind: "external"; url: string }
  | { kind: "file"; url: string }
  | { kind: "module_ref"; title: string; url: string }
  | { kind: "internal_link"; url: string };

export interface DownloadedFileRecord {
  title: string;
  file: string;
  sizeBytes: number;
  sourceUrl: string;
}

export interface SkippedFileRecord {
  title: string;
  sizeMB: string;
  sourceUrl: string;
}

export interface ExternalLinkRecord {
  label: string;
  url: string;
}

export interface ExportedModuleManifest {
  moduleId: number;
  title: string;
  lastModifiedDate?: string | null;
  folder: string;
  descriptionText: string;
  downloadedFiles: DownloadedFileRecord[];
  skippedFiles: SkippedFileRecord[];
  externalLinks: ExternalLinkRecord[];
  subModules: ExportedModuleManifest[];
}

export interface ExportStats {
  downloaded: number;
  skippedLarge: number;
  failed: number;
  processedFiles: number;
  totalFiles: number;
  totalBytes: number;
}

export type ExportEventKind =
  | "module"
  | "downloading"
  | "downloaded"
  | "skipped"
  | "failed"
  | "done"
  | "error";

export interface ExportEvent {
  id: number;
  timestamp: string;
  kind: ExportEventKind;
  message: string;
  detail?: string;
  stats: ExportStats;
}

export interface TabFallbackDownloadResult {
  ok: boolean;
  status?: number;
  sessionExpired?: boolean;
  skippedLarge?: boolean;
  sizeBytes?: number;
  contentDisposition?: string | null;
  finalUrl?: string;
  base64?: string;
}

export type TabFetchFallback = (
  url: string,
  maxBytes: number
) => Promise<TabFallbackDownloadResult | null>;

export interface ExportOptions {
  orgUnitId: string;
  courseTitle: string;
  courseRoot?: string | null;
  selectedModuleIds?: Set<number> | null;
  maxFileSizeMB?: number;
  flat?: boolean;
  signal?: AbortSignal;
  tabFetchFallback?: TabFetchFallback;
  onProgress?: (message: string) => void;
  onEvent?: (event: ExportEvent) => void;
}

export interface ModuleSummary {
  moduleId: number;
  title: string;
  lastModifiedDate?: string | null;
  fileCount: number;
  subModuleCount: number;
  externalLinkCount: number;
}

export class ExportCancelledError extends Error {
  constructor() {
    super("Export cancelled by user.");
    this.name = "ExportCancelledError";
  }
}

export interface PickerWindow extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: "read" | "readwrite";
    startIn?: "desktop" | "documents" | "downloads" | "music" | "pictures" | "videos";
  }) => Promise<FileSystemDirectoryHandle>;
}

function nowTimeStamp(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function decodeBase64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export class BrightspaceExporter {
  public origin: string;
  public rcodeToTopicUrl = new Map<string, string>();
  public rcodeToModule = new Map<string, string>();
  public courseRoot: string | null = null;

  constructor(origin: string, initialCourseRoot?: string | null) {
    this.origin = origin;
    this.courseRoot = initialCourseRoot || null;
  }

  static sanitizeName(name?: string | null): string {
    return (
      (name || "untitled")
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/\.+$/, "")
        .slice(0, 110) || "untitled"
    );
  }

  static encodeContentPath(rawPath: string): string {
    return rawPath
      .split("/")
      .map((seg) => {
        if (!seg) return "";
        let decoded = seg;
        try {
          decoded = decodeURIComponent(seg);
        } catch {
          /* keep raw segment */
        }
        return encodeURIComponent(decoded);
      })
      .join("/");
  }

  static extractLinksFromHtml(html?: string | null): ExtractedLink[] {
    if (!html) return [];
    const links: ExtractedLink[] = [];

    try {
      const parsed = new DOMParser().parseFromString(html, "text/html");
      for (const a of parsed.querySelectorAll("a[href]")) {
        const href = (a.getAttribute("href") || "").trim();
        const label = (a.textContent || "").replace(/\s+/g, " ").trim();
        if (
          href &&
          !href.startsWith("mailto:") &&
          !href.startsWith("javascript:") &&
          !href.startsWith("#")
        ) {
          links.push({ href, label });
        }
      }
      return links;
    } catch {
      const unescape = (s: string) =>
        s
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'");
      const regex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let m: RegExpExecArray | null;
      while ((m = regex.exec(html)) !== null) {
        const href = unescape(m[1]).trim();
        const label = unescape(m[2].replace(/<[^>]+>/g, ""))
          .replace(/\s+/g, " ")
          .trim();
        if (
          href &&
          !href.startsWith("mailto:") &&
          !href.startsWith("javascript:") &&
          !href.startsWith("#")
        ) {
          links.push({ href, label });
        }
      }
      return links;
    }
  }

  indexToc(toc: TocResponse, orgUnitId: string, heCourseRoot?: string | null): void {
    this.rcodeToTopicUrl.clear();
    this.rcodeToModule.clear();
    this.courseRoot = heCourseRoot || this.courseRoot || null;

    const walk = (mod: TocModule) => {
      if (!this.courseRoot && mod.DefaultPath) {
        const m = mod.DefaultPath.match(/^\/content\/enforced\/[^/]+\//);
        if (m) this.courseRoot = m[0];
      }
      if (mod.ActivityId) {
        const rcode = mod.ActivityId.split("/").pop();
        if (rcode) this.rcodeToModule.set(rcode, mod.Title);
      }
      for (const topic of mod.Topics || []) {
        if (topic.ActivityId && !topic.IsBroken && topic.Url) {
          const rcode = topic.ActivityId.split("/").pop();
          if (rcode) this.rcodeToTopicUrl.set(rcode, topic.Url);
        }
      }
      for (const child of mod.Modules || []) walk(child);
    };

    for (const mod of toc.Modules || []) walk(mod);
    if (!this.courseRoot) this.courseRoot = `/content/enforced/${orgUnitId}/`;
  }

  resolveInternalLink(href: string): ResolvedLink {
    let parsed: URL;
    try {
      parsed = new URL(href, this.origin);
    } catch {
      return { kind: "ignore" };
    }

    if (parsed.origin !== this.origin) {
      return { kind: "external", url: parsed.href };
    }

    if (parsed.pathname.startsWith("/content/enforced/")) {
      return {
        kind: "file",
        url: `${this.origin}${BrightspaceExporter.encodeContentPath(parsed.pathname)}`,
      };
    }

    if (parsed.pathname.includes("quickLink.d2l")) {
      const type = parsed.searchParams.get("type");
      if (type === "coursefile") {
        const fileId = parsed.searchParams.get("fileId");
        if (!fileId) return { kind: "ignore" };
        const base = this.courseRoot || "/";
        const root = base.endsWith("/") ? base : `${base}/`;
        return {
          kind: "file",
          url: `${this.origin}${BrightspaceExporter.encodeContentPath(root + fileId)}`,
        };
      }
      if (type === "content") {
        const rcode = parsed.searchParams.get("rcode");
        if (rcode && this.rcodeToTopicUrl.has(rcode)) {
          const topicUrl = this.rcodeToTopicUrl.get(rcode)!;
          if (topicUrl.startsWith("/content/enforced/")) {
            return {
              kind: "file",
              url: `${this.origin}${BrightspaceExporter.encodeContentPath(topicUrl)}`,
            };
          }
          return { kind: "external", url: topicUrl };
        }
        if (rcode && this.rcodeToModule.has(rcode)) {
          return {
            kind: "module_ref",
            title: this.rcodeToModule.get(rcode)!,
            url: parsed.href,
          };
        }
      }
    }

    return { kind: "internal_link", url: parsed.href };
  }

  summarizeModule(mod: TocModule): ModuleSummary {
    let fileCount = 0;
    let subModuleCount = 0;
    let externalLinkCount = 0;

    const walk = (node: TocModule, isRoot: boolean) => {
      if (!isRoot) subModuleCount++;
      const seenUrls = new Set<string>();
      const seenExtUrls = new Set<string>();

      for (const topic of node.Topics || []) {
        if (topic.IsBroken || !topic.Url) continue;
        if (topic.Url.startsWith("/content/enforced/")) {
          const fullUrl = `${this.origin}${BrightspaceExporter.encodeContentPath(topic.Url)}`;
          if (!seenUrls.has(fullUrl)) {
            seenUrls.add(fullUrl);
            fileCount++;
          }
        } else if (topic.Url.startsWith("http")) {
          if (!seenExtUrls.has(topic.Url)) {
            seenExtUrls.add(topic.Url);
            externalLinkCount++;
          }
        }
      }

      for (const link of BrightspaceExporter.extractLinksFromHtml(node.Description?.Html)) {
        const resolved = this.resolveInternalLink(link.href);
        if (resolved.kind === "file") {
          if (!seenUrls.has(resolved.url)) {
            seenUrls.add(resolved.url);
            fileCount++;
          }
        } else if (resolved.kind === "external") {
          if (!seenExtUrls.has(resolved.url)) {
            seenExtUrls.add(resolved.url);
            externalLinkCount++;
          }
        }
      }

      for (const child of node.Modules || []) {
        walk(child, false);
      }
    };

    walk(mod, true);

    return {
      moduleId: mod.ModuleId,
      title: mod.Title,
      lastModifiedDate: mod.LastModifiedDate,
      fileCount,
      subModuleCount,
      externalLinkCount,
    };
  }

  countFilesForExport(modules: TocModule[], flat = false): number {
    if (!flat) {
      return modules.reduce(
        (sum, mod) => sum + this.summarizeModule(mod).fileCount,
        0
      );
    }

    const globalSeen = new Set<string>();
    const walk = (node: TocModule) => {
      for (const topic of node.Topics || []) {
        if (topic.IsBroken || !topic.Url) continue;
        if (topic.Url.startsWith("/content/enforced/")) {
          const fullUrl = `${this.origin}${BrightspaceExporter.encodeContentPath(topic.Url)}`;
          globalSeen.add(fullUrl);
        }
      }
      for (const link of BrightspaceExporter.extractLinksFromHtml(
        node.Description?.Html
      )) {
        const resolved = this.resolveInternalLink(link.href);
        if (resolved.kind === "file") {
          globalSeen.add(resolved.url);
        }
      }
      for (const child of node.Modules || []) {
        walk(child);
      }
    };

    for (const mod of modules) walk(mod);
    return globalSeen.size;
  }

  private isLoginRedirect(res: Response): boolean {
    if (res.url.includes("/d2l/login") || res.url.includes("sso.tudelft.nl")) {
      return true;
    }
    try {
      const targetOrigin = new URL(res.url).origin;
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (
        res.redirected &&
        targetOrigin !== this.origin &&
        ct.includes("text/html") &&
        /login|sso|saml|shibboleth|adfs|oauth/i.test(res.url)
      ) {
        return true;
      }
    } catch {
      /* ignore malformed url */
    }
    return false;
  }

  private deriveUniqueFilename(
    disp: string | null,
    finalUrl: string,
    fallbackName: string,
    usedNames: Set<string>
  ): string {
    let rawName = "";
    if (disp) {
      const m = disp.match(/filename\*?=(?:UTF-8''|")?([^";\r\n]+)/i);
      if (m) {
        try {
          rawName = decodeURIComponent(m[1].replace(/"/g, "").trim());
        } catch {
          rawName = m[1];
        }
      }
    }
    if (!rawName) {
      try {
        const seg = new URL(finalUrl).pathname.split("/").pop() || fallbackName;
        try {
          rawName = decodeURIComponent(seg);
        } catch {
          rawName = seg;
        }
      } catch {
        rawName = fallbackName;
      }
    }

    let safeName = BrightspaceExporter.sanitizeName(rawName);
    if (usedNames.has(safeName.toLowerCase())) {
      const dot = safeName.lastIndexOf(".");
      const base = dot > 0 ? safeName.slice(0, dot) : safeName;
      const ext = dot > 0 ? safeName.slice(dot) : "";
      let n = 2;
      while (usedNames.has(`${base}_${n}${ext}`.toLowerCase())) n++;
      safeName = `${base}_${n}${ext}`;
    }
    usedNames.add(safeName.toLowerCase());
    return safeName;
  }

  async writeTextFile(
    dirHandle: FileSystemDirectoryHandle,
    filename: string,
    content: string
  ): Promise<void> {
    const fh = await dirHandle.getFileHandle(filename, { create: true });
    const writable = await fh.createWritable();
    await writable.write(content);
    await writable.close();
  }

  async downloadFileToDir(
    url: string,
    dirHandle: FileSystemDirectoryHandle,
    usedNames: Set<string>,
    options: {
      maxBytes?: number;
      fallbackName?: string;
      signal?: AbortSignal;
      tabFetchFallback?: TabFetchFallback;
    }
  ): Promise<
    | { ok: true; filename: string; sizeBytes: number }
    | { ok: false; skippedLarge: true; sizeBytes: number; url: string }
    | { ok: false; skippedLarge?: false; status: number }
  > {
    const {
      maxBytes = 0,
      fallbackName = "file",
      signal,
      tabFetchFallback,
    } = options;

    if (signal?.aborted) throw new ExportCancelledError();

    const controller = new AbortController();
    const onAbort = () => controller.abort();
    signal?.addEventListener("abort", onAbort, { once: true });

    try {
      const res = await fetch(url, {
        credentials: "include",
        signal: controller.signal,
      });

      const loginRedirect = this.isLoginRedirect(res);
      const authError = res.status === 401 || res.status === 403;

      if (loginRedirect || authError) {
        controller.abort();

        // Attempt same-origin tab fetch fallback before declaring session expired
        if (tabFetchFallback) {
          const fallback = await tabFetchFallback(url, maxBytes);
          if (fallback) {
            if (fallback.sessionExpired) {
              throw new Error("Session expired (redirected to login).");
            }
            if (fallback.skippedLarge) {
              return {
                ok: false,
                skippedLarge: true,
                sizeBytes: fallback.sizeBytes || 0,
                url,
              };
            }
            if (fallback.ok && fallback.base64) {
              const bytes = decodeBase64ToBytes(fallback.base64);
              const safeName = this.deriveUniqueFilename(
                fallback.contentDisposition || null,
                fallback.finalUrl || url,
                fallbackName,
                usedNames
              );
              const fh = await dirHandle.getFileHandle(safeName, { create: true });
              const writable = await fh.createWritable();
              await writable.write(bytes);
              await writable.close();
              return { ok: true, filename: safeName, sizeBytes: bytes.byteLength };
            }
            if (!fallback.ok && fallback.status) {
              return { ok: false, status: fallback.status };
            }
          }
        }

        if (loginRedirect) {
          throw new Error("Session expired (redirected to login).");
        }
        return { ok: false, status: res.status };
      }

      if (!res.ok) {
        controller.abort();
        return { ok: false, status: res.status };
      }

      const contentLength = Number(res.headers.get("content-length") || 0);
      if (maxBytes > 0 && contentLength > maxBytes) {
        controller.abort();
        return {
          ok: false,
          skippedLarge: true,
          sizeBytes: contentLength,
          url,
        };
      }

      const safeName = this.deriveUniqueFilename(
        res.headers.get("content-disposition"),
        res.url || url,
        fallbackName,
        usedNames
      );

      const fh = await dirHandle.getFileHandle(safeName, { create: true });
      const writable = await fh.createWritable();
      let writtenBytes = contentLength;

      try {
        if (res.body && typeof res.body.pipeTo === "function") {
          await res.body.pipeTo(writable);
        } else {
          const buf = await res.arrayBuffer();
          writtenBytes = buf.byteLength;
          await writable.write(buf);
          await writable.close();
        }
      } catch (writeErr) {
        try {
          await writable.abort();
        } catch {
          /* already aborted or closed */
        }
        throw writeErr;
      }

      if (!writtenBytes) {
        try {
          writtenBytes = (await fh.getFile()).size;
        } catch {
          /* ignore stat error */
        }
      }

      return { ok: true, filename: safeName, sizeBytes: writtenBytes };
    } catch (err) {
      if (signal?.aborted) {
        throw new ExportCancelledError();
      }
      throw err;
    } finally {
      signal?.removeEventListener("abort", onAbort);
    }
  }

  async exportToDirectory(
    rootDirHandle: FileSystemDirectoryHandle,
    toc: TocResponse,
    options: ExportOptions
  ): Promise<{ courseFolderName: string; stats: ExportStats }> {
    const {
      orgUnitId,
      courseTitle,
      courseRoot,
      selectedModuleIds = null,
      maxFileSizeMB = 100,
      flat = false,
      signal,
      tabFetchFallback,
      onProgress = () => {},
      onEvent = () => {},
    } = options;

    this.indexToc(toc, orgUnitId, courseRoot);

    const topModules = [...(toc.Modules || [])]
      .sort((a, b) => (a.SortOrder ?? 0) - (b.SortOrder ?? 0))
      .filter((m) => !selectedModuleIds || selectedModuleIds.has(m.ModuleId));

    const totalFiles = this.countFilesForExport(topModules, flat);

    const maxBytes = maxFileSizeMB > 0 ? maxFileSizeMB * 1024 * 1024 : 0;
    const courseFolderName = BrightspaceExporter.sanitizeName(
      `${courseTitle} (${orgUnitId})`
    );
    const courseDir = await rootDirHandle.getDirectoryHandle(courseFolderName, {
      create: true,
    });

    const stats: ExportStats = {
      downloaded: 0,
      skippedLarge: 0,
      failed: 0,
      processedFiles: 0,
      totalFiles,
      totalBytes: 0,
    };

    // Shared state used when flat === true
    const globalUsedNames = new Set<string>(["readme.md", "course_export.json"]);
    type FlatCacheEntry =
      | { ok: true; filename: string; sizeBytes: number }
      | { ok: false; skippedLarge: true; sizeMB: string }
      | { ok: false; skippedLarge?: false; status: number };
    const globalUrlCache = new Map<string, FlatCacheEntry>();
    const flatMdSections: string[] = [
      `# ${courseTitle}`,
      "",
      `- **Org Unit ID:** ${orgUnitId}`,
      `- **Exported:** ${new Date().toISOString()}`,
      "",
    ];

    let eventCounter = 0;
    const emit = (kind: ExportEventKind, message: string, detail?: string) => {
      onProgress(message);
      onEvent({
        id: ++eventCounter,
        timestamp: nowTimeStamp(),
        kind,
        message,
        detail,
        stats: { ...stats },
      });
    };

    const processModule = async (
      mod: TocModule,
      parentDir: FileSystemDirectoryHandle,
      index: number,
      relPath: string,
      depth: number
    ): Promise<ExportedModuleManifest> => {
      if (signal?.aborted) throw new ExportCancelledError();

      const prefix = String(index + 1).padStart(2, "0");
      const dirName = `${prefix}_${BrightspaceExporter.sanitizeName(
        mod.Title || `Module_${mod.ModuleId}`
      )}`;
      const modDir = flat
        ? courseDir
        : await parentDir.getDirectoryHandle(dirName, {
            create: true,
          });
      const curRelPath = flat
        ? ""
        : relPath
          ? `${relPath}/${dirName}`
          : dirName;

      emit("module", `Entering ${flat ? mod.Title : curRelPath}`);

      const seenUrlsInModule = new Set<string>();
      const usedNames = flat ? globalUsedNames : new Set<string>(["readme.md"]);
      const downloadedFiles: DownloadedFileRecord[] = [];
      const skippedFiles: SkippedFileRecord[] = [];
      const externalLinks: ExternalLinkRecord[] = [];
      const seenExtUrls = new Set<string>();

      const addExternal = (label: string, url: string) => {
        if (!seenExtUrls.has(url)) {
          seenExtUrls.add(url);
          externalLinks.push({ label: label || url, url });
        }
      };

      const tryDownload = async (fileUrl: string, title?: string) => {
        if (signal?.aborted) throw new ExportCancelledError();
        if (seenUrlsInModule.has(fileUrl)) return;
        seenUrlsInModule.add(fileUrl);

        let nameHint = title || "file";
        if (!title) {
          try {
            nameHint = decodeURIComponent(
              new URL(fileUrl).pathname.split("/").pop() || "file"
            );
          } catch {
            nameHint = "file";
          }
        }

        // In flat mode, reuse already-downloaded file records if referenced again
        if (flat && globalUrlCache.has(fileUrl)) {
          const cached = globalUrlCache.get(fileUrl)!;
          if (cached.ok) {
            downloadedFiles.push({
              title: title || cached.filename,
              file: cached.filename,
              sizeBytes: cached.sizeBytes,
              sourceUrl: fileUrl,
            });
          } else if (cached.skippedLarge) {
            skippedFiles.push({
              title: nameHint,
              sizeMB: cached.sizeMB,
              sourceUrl: fileUrl,
            });
          }
          return;
        }

        emit("downloading", nameHint, flat ? mod.Title : curRelPath);

        const result = await this.downloadFileToDir(fileUrl, modDir, usedNames, {
          maxBytes,
          fallbackName: nameHint,
          signal,
          tabFetchFallback,
        });

        stats.processedFiles++;

        if (result.ok) {
          stats.downloaded++;
          stats.totalBytes += result.sizeBytes || 0;
          if (flat) globalUrlCache.set(fileUrl, result);
          downloadedFiles.push({
            title: title || result.filename,
            file: result.filename,
            sizeBytes: result.sizeBytes,
            sourceUrl: fileUrl,
          });
          const mbLabel =
            result.sizeBytes >= 1048576
              ? `${(result.sizeBytes / 1048576).toFixed(1)} MB`
              : `${Math.max(1, Math.round(result.sizeBytes / 1024))} KB`;
          emit("downloaded", result.filename, mbLabel);
        } else if (result.skippedLarge) {
          stats.skippedLarge++;
          const mb = (result.sizeBytes / 1048576).toFixed(1);
          if (flat) {
            globalUrlCache.set(fileUrl, {
              ok: false,
              skippedLarge: true,
              sizeMB: mb,
            });
          }
          skippedFiles.push({
            title: nameHint,
            sizeMB: mb,
            sourceUrl: fileUrl,
          });
          emit("skipped", nameHint, `>${maxFileSizeMB} MB (${mb} MB)`);
        } else {
          stats.failed++;
          if (flat) {
            globalUrlCache.set(fileUrl, { ok: false, status: result.status });
          }
          emit("failed", nameHint, `HTTP ${result.status}`);
        }
      };

      // 1. Formal Brightspace Topics
      const topics = [...(mod.Topics || [])].sort(
        (a, b) => (a.SortOrder ?? 0) - (b.SortOrder ?? 0)
      );
      for (const topic of topics) {
        if (topic.IsBroken || !topic.Url) continue;
        if (topic.Url.startsWith("/content/enforced/")) {
          const fullUrl = `${this.origin}${BrightspaceExporter.encodeContentPath(topic.Url)}`;
          await tryDownload(fullUrl, topic.Title);
        } else if (topic.Url.startsWith("http")) {
          addExternal(topic.Title || topic.Url, topic.Url);
        }
      }

      // 2. Embedded links inside Description.Html
      for (const link of BrightspaceExporter.extractLinksFromHtml(
        mod.Description?.Html
      )) {
        const resolved = this.resolveInternalLink(link.href);
        if (resolved.kind === "file") {
          await tryDownload(resolved.url, link.label);
        } else if (resolved.kind === "external") {
          addExternal(link.label, resolved.url);
        }
      }

      // 3. Build Markdown section (either per-folder README.md or appended to combined README.md)
      const descText = (mod.Description?.Text || "")
        .replace(/\r\n/g, "\n")
        .trim();
      const hLevel = flat ? "#".repeat(Math.min(depth + 1, 6)) : "#";
      const subH = flat ? "#".repeat(Math.min(depth + 2, 6)) : "##";

      const md: string[] = [
        `${hLevel} ${mod.Title}`,
        "",
        `- **Module ID:** ${mod.ModuleId}`,
        `- **Last Modified:** ${mod.LastModifiedDate || "N/A"}`,
        "",
      ];

      if (descText) {
        md.push(`${subH} Description`, "", descText, "");
      }
      if (downloadedFiles.length) {
        md.push(`${subH} Files`, "");
        for (const f of downloadedFiles) {
          md.push(`- [${f.title}](./${encodeURIComponent(f.file)})`);
        }
        md.push("");
      }
      if (skippedFiles.length) {
        md.push(`${subH} Skipped Large Files`, "");
        for (const f of skippedFiles) {
          md.push(`- ${f.title} (${f.sizeMB} MB) — ${f.sourceUrl}`);
        }
        md.push("");
      }
      if (externalLinks.length) {
        md.push(`${subH} External Links`, "");
        for (const l of externalLinks) {
          md.push(`- [${l.label}](${l.url})`);
        }
        md.push("");
      }

      if (flat) {
        flatMdSections.push(md.join("\n"), "---", "");
      } else {
        await this.writeTextFile(modDir, "README.md", md.join("\n"));
      }

      // 4. Recurse into child modules
      const subModules = [...(mod.Modules || [])].sort(
        (a, b) => (a.SortOrder ?? 0) - (b.SortOrder ?? 0)
      );
      const childExports: ExportedModuleManifest[] = [];
      for (let i = 0; i < subModules.length; i++) {
        childExports.push(
          await processModule(subModules[i], modDir, i, curRelPath, depth + 1)
        );
      }

      return {
        moduleId: mod.ModuleId,
        title: mod.Title,
        lastModifiedDate: mod.LastModifiedDate,
        folder: curRelPath,
        descriptionText: descText,
        downloadedFiles,
        skippedFiles,
        externalLinks,
        subModules: childExports,
      };
    };

    const manifestModules: ExportedModuleManifest[] = [];
    for (let i = 0; i < topModules.length; i++) {
      manifestModules.push(
        await processModule(topModules[i], courseDir, i, "", 1)
      );
    }

    if (flat) {
      await this.writeTextFile(
        courseDir,
        "README.md",
        flatMdSections.join("\n")
      );
    }

    const manifest = {
      orgUnitId,
      courseTitle,
      flat,
      exportedAt: new Date().toISOString(),
      stats: {
        downloaded: stats.downloaded,
        skippedLarge: stats.skippedLarge,
        failed: stats.failed,
      },
      modules: manifestModules,
    };

    await this.writeTextFile(
      courseDir,
      "course_export.json",
      JSON.stringify(manifest, null, 2)
    );

    emit(
      "done",
      `Saved to "${courseFolderName}"`,
      `${stats.downloaded} downloaded · ${stats.skippedLarge} skipped · ${stats.failed} failed`
    );

    return { courseFolderName, stats };
  }
}
