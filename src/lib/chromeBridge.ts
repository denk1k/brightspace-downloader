import type {
  TabFallbackDownloadResult,
  TocResponse,
} from "@/lib/exporter";

export interface CourseContext {
  tabId: number;
  origin: string;
  pageUrl: string;
  orgUnitId: string;
  courseTitle: string;
  courseRoot: string | null;
}

export type InspectTabResult =
  | {
      ok: true;
      context: CourseContext;
      toc: TocResponse;
    }
  | {
      ok: false;
      reason:
        | "no_tab"
        | "restricted_url"
        | "no_course"
        | "toc_error"
        | "script_error";
      message: string;
      pageUrl?: string;
    };

export interface ExportJob {
  jobId: string;
  createdAt: number;
  context: CourseContext;
  toc: TocResponse;
  selectedModuleIds: number[];
  maxFileSizeMB: number;
  flat?: boolean;
}

export interface DiscoveredTab {
  tabId: number;
  title: string;
  url: string;
}

const JOB_PREFIX = "bs_export_job_";

/**
 * Self-contained function executed in the Brightspace tab's MAIN world.
 * Must NOT reference any outer imports or variables.
 */
async function mainWorldInspectAndFetchToc(): Promise<
  | {
      ok: true;
      origin: string;
      pageUrl: string;
      orgUnitId: string;
      courseTitle: string;
      courseRoot: string | null;
      toc: TocResponse;
    }
  | {
      ok: false;
      reason: "no_course" | "toc_error";
      message: string;
      pageUrl: string;
    }
> {
  const topWin = (() => {
    try {
      return window.top && window.top.document ? window.top : window;
    } catch {
      return window;
    }
  })();
  const topDoc = topWin.document;
  const loc = topWin.location;
  const origin = loc.origin;

  let orgUnitId: string | null = null;
  try {
    const ctx = topDoc.documentElement.dataset.globalContext;
    if (ctx) orgUnitId = String(JSON.parse(ctx).orgUnitId || "") || null;
  } catch {
    /* ignore */
  }

  if (!orgUnitId) {
    const pathMatch = loc.pathname.match(
      /\/d2l\/(?:home|le\/lessons|le|lms\/[^/]+)\/(\d+)/
    );
    const queryMatch = new URLSearchParams(loc.search).get("ou");
    orgUnitId = pathMatch?.[1] || queryMatch || null;
  }

  if (!orgUnitId) {
    return {
      ok: false,
      reason: "no_course",
      message: "No Brightspace course detected on this page.",
      pageUrl: loc.href,
    };
  }

  const courseTitle =
    topDoc
      .querySelector(".d2l-navigation-s-title-container a")
      ?.textContent?.trim() ||
    topDoc.title.replace(/^Loading\.\.\.\s*-\s*/i, "").trim() ||
    `Course_${orgUnitId}`;

  let courseRoot: string | null = null;
  try {
    const heCtx = topDoc.documentElement.dataset.heContext;
    if (heCtx) {
      const parsed = JSON.parse(heCtx);
      if (parsed.orgUnitPath) courseRoot = String(parsed.orgUnitPath);
    }
  } catch {
    /* ignore */
  }

  // Acquire JWT token (cached in D2L.Fetch.Tokens or minted via XSRF.Token)
  let token: string | null = null;
  const nowSec = Math.floor(Date.now() / 1000);

  try {
    const raw = topWin.localStorage.getItem("D2L.Fetch.Tokens");
    if (raw) {
      const tokens = JSON.parse(raw) as Record<
        string,
        { access_token?: string; expires_at?: number }
      >;
      const preferred =
        tokens["*:*:*"] ||
        Object.values(tokens).find((t) => {
          if (!t?.access_token) return false;
          const exp =
            t.expires_at && t.expires_at > 1e12
              ? t.expires_at / 1000
              : t.expires_at;
          return !exp || exp > nowSec + 60;
        });
      if (preferred?.access_token) {
        const exp =
          preferred.expires_at && preferred.expires_at > 1e12
            ? preferred.expires_at / 1000
            : preferred.expires_at;
        if (!exp || exp > nowSec + 60) {
          token = preferred.access_token;
        }
      }
    }
  } catch {
    /* ignore */
  }

  if (!token) {
    try {
      const xsrf = topWin.localStorage.getItem("XSRF.Token");
      if (xsrf) {
        const tokenRes = await fetch(`${origin}/d2l/lp/auth/oauth2/token`, {
          method: "POST",
          credentials: "include",
          headers: {
            "content-type": "application/x-www-form-urlencoded",
            "x-csrf-token": xsrf,
          },
          body: "scope=*:*:*",
        });
        if (tokenRes.ok) {
          const data = (await tokenRes.json()) as { access_token?: string };
          if (data?.access_token) token = data.access_token;
        }
      }
    } catch {
      /* ignore */
    }
  }

  try {
    const headers: Record<string, string> = { accept: "application/json" };
    if (token) headers.authorization = `Bearer ${token}`;

    const url = `${origin}/d2l/api/le/unstable/${orgUnitId}/content/toc?loadDescription=true`;
    const res = await fetch(url, { credentials: "include", headers });
    if (!res.ok) {
      return {
        ok: false,
        reason: "toc_error",
        message: `Brightspace ToC API returned HTTP ${res.status}. Make sure you are signed in to this course.`,
        pageUrl: loc.href,
      };
    }

    const toc = (await res.json()) as TocResponse;
    return {
      ok: true,
      origin,
      pageUrl: loc.href,
      orgUnitId,
      courseTitle,
      courseRoot,
      toc,
    };
  } catch (err) {
    return {
      ok: false,
      reason: "toc_error",
      message: err instanceof Error ? err.message : "Failed to fetch ToC.",
      pageUrl: loc.href,
    };
  }
}

/**
 * Self-contained MAIN-world fallback fetcher used ONLY if direct extension
 * fetch hits an auth/cookie redirect while the source Brightspace tab is open.
 */
async function mainWorldFallbackDownload(
  url: string,
  maxBytes: number
): Promise<TabFallbackDownloadResult> {
  const controller = new AbortController();
  const res = await fetch(url, {
    credentials: "include",
    signal: controller.signal,
  });

  if (res.url.includes("/d2l/login") || res.url.includes("sso.tudelft.nl")) {
    controller.abort();
    return { ok: false, sessionExpired: true };
  }

  if (!res.ok) {
    controller.abort();
    return { ok: false, status: res.status };
  }

  const contentLength = Number(res.headers.get("content-length") || 0);
  if (maxBytes > 0 && contentLength > maxBytes) {
    controller.abort();
    return { ok: false, skippedLarge: true, sizeBytes: contentLength };
  }

  // Cap IPC payload size for the fallback path (~35 MB binary -> ~47 MB base64)
  if (contentLength > 35 * 1024 * 1024) {
    controller.abort();
    return { ok: false, status: 413 };
  }

  const buf = await res.arrayBuffer();
  if (maxBytes > 0 && buf.byteLength > maxBytes) {
    return { ok: false, skippedLarge: true, sizeBytes: buf.byteLength };
  }

  const bytes = new Uint8Array(buf);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }

  return {
    ok: true,
    sizeBytes: buf.byteLength,
    contentDisposition: res.headers.get("content-disposition"),
    finalUrl: res.url,
    base64: btoa(binary),
  };
}

export async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  if (typeof chrome === "undefined" || !chrome.tabs) return null;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab ?? null;
}

export async function inspectTab(tabId: number, knownUrl?: string): Promise<InspectTabResult> {
  if (typeof chrome === "undefined" || !chrome.scripting) {
    return {
      ok: false,
      reason: "script_error",
      message: "Chrome extension scripting API is unavailable in this preview.",
    };
  }

  let tabUrl = knownUrl;
  if (!tabUrl) {
    try {
      const tab = await chrome.tabs.get(tabId);
      tabUrl = tab.url;
    } catch {
      return {
        ok: false,
        reason: "no_tab",
        message: "The source browser tab is no longer open.",
      };
    }
  }

  if (
    !tabUrl ||
    tabUrl.startsWith("chrome://") ||
    tabUrl.startsWith("chrome-extension://") ||
    tabUrl.startsWith("edge://") ||
    tabUrl.startsWith("about:") ||
    tabUrl.startsWith("https://chromewebstore.google.com")
  ) {
    return {
      ok: false,
      reason: "restricted_url",
      message: "Open a Brightspace course page first, then click the exporter icon.",
      pageUrl: tabUrl,
    };
  }

  try {
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId },
      world: "MAIN",
      func: mainWorldInspectAndFetchToc,
    });

    const result = injection?.result;
    if (!result) {
      return {
        ok: false,
        reason: "script_error",
        message: "Could not read course context from the active tab.",
        pageUrl: tabUrl,
      };
    }

    if (!result.ok) {
      return {
        ok: false,
        reason: result.reason,
        message: result.message,
        pageUrl: result.pageUrl,
      };
    }

    return {
      ok: true,
      context: {
        tabId,
        origin: result.origin,
        pageUrl: result.pageUrl,
        orgUnitId: result.orgUnitId,
        courseTitle: result.courseTitle,
        courseRoot: result.courseRoot,
      },
      toc: result.toc,
    };
  } catch (err) {
    return {
      ok: false,
      reason: "script_error",
      message:
        err instanceof Error
          ? err.message
          : "Unable to inspect this page. Reload the Brightspace tab and try again.",
      pageUrl: tabUrl,
    };
  }
}

export async function inspectActiveTab(): Promise<InspectTabResult> {
  const tab = await getActiveTab();
  if (!tab?.id) {
    return {
      ok: false,
      reason: "no_tab",
      message: "No active browser tab found.",
    };
  }
  return inspectTab(tab.id, tab.url);
}

export async function findBrightspaceTabs(): Promise<DiscoveredTab[]> {
  if (typeof chrome === "undefined" || !chrome.tabs) return [];
  const tabs = await chrome.tabs.query({});
  return tabs
    .filter(
      (t): t is chrome.tabs.Tab & { id: number; url: string } =>
        Boolean(t.id && t.url && /^https?:\/\//i.test(t.url)) &&
        (/\/d2l\//i.test(t.url!) || /brightspace/i.test(t.url!))
    )
    .map((t) => ({
      tabId: t.id,
      title: (t.title || t.url).replace(/^Loading\.\.\.\s*-\s*/i, "").trim(),
      url: t.url,
    }));
}

export function createTabFetchFallback(tabId?: number | null) {
  if (!tabId || typeof chrome === "undefined" || !chrome.scripting) {
    return undefined;
  }
  return async (
    url: string,
    maxBytes: number
  ): Promise<TabFallbackDownloadResult | null> => {
    try {
      const [injection] = await chrome.scripting.executeScript({
        target: { tabId },
        world: "MAIN",
        func: mainWorldFallbackDownload,
        args: [url, maxBytes],
      });
      return injection?.result ?? null;
    } catch {
      return null;
    }
  };
}

export async function saveExportJob(job: ExportJob): Promise<void> {
  const key = `${JOB_PREFIX}${job.jobId}`;

  if (typeof chrome !== "undefined" && chrome.storage?.session) {
    // Prune older session jobs to stay comfortably within quota
    try {
      const all = await chrome.storage.session.get(null);
      const oldKeys = Object.keys(all)
        .filter((k) => k.startsWith(JOB_PREFIX))
        .sort()
        .slice(0, -3);
      if (oldKeys.length) {
        await chrome.storage.session.remove(oldKeys);
      }
    } catch {
      /* ignore pruning error */
    }
    await chrome.storage.session.set({ [key]: job });
    return;
  }

  try {
    sessionStorage.setItem(key, JSON.stringify(job));
  } catch {
    /* ignore */
  }
}

export async function loadExportJob(jobId: string): Promise<ExportJob | null> {
  const key = `${JOB_PREFIX}${jobId}`;

  if (typeof chrome !== "undefined" && chrome.storage?.session) {
    try {
      const res = await chrome.storage.session.get(key);
      if (res[key]) return res[key] as ExportJob;
    } catch {
      /* ignore */
    }
  }

  try {
    const raw = sessionStorage.getItem(key);
    if (raw) return JSON.parse(raw) as ExportJob;
  } catch {
    /* ignore */
  }

  return null;
}

export async function openWorkbenchWithJob(job: ExportJob): Promise<void> {
  await saveExportJob(job);
  const url =
    typeof chrome !== "undefined" && chrome.runtime?.getURL
      ? chrome.runtime.getURL(
          `workbench.html?job=${encodeURIComponent(job.jobId)}&tabId=${job.context.tabId}`
        )
      : `./workbench.html?job=${encodeURIComponent(job.jobId)}&tabId=${job.context.tabId}`;

  if (typeof chrome !== "undefined" && chrome.tabs?.create) {
    await chrome.tabs.create({ url, active: true });
    window.close();
  } else {
    window.open(url, "_blank");
  }
}
