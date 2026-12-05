import * as React from "react";

export type ThemeMode = "light" | "dark";

export type VoiceId =
  | "vulf"
  | "tupe"
  | "lohi"
  | "la210"
  | "pool97"
  | "marigold";

export interface SpineVoice {
  id: VoiceId;
  name: string;
  shortName: string;
  swatchKey: "vulf" | "tupe" | "lohi" | "emerald" | "pool" | "amber";
  hue: number;
  badgeTop: string;
  badgeSub: string;
  watermark: string;
  darkInkOnSpine: boolean;
}

export const SPINE_VOICES: SpineVoice[] = [
  {
    id: "vulf",
    name: "Vulf Brick",
    shortName: "Vulf",
    swatchKey: "vulf",
    hue: 18,
    badgeTop: "VULF",
    badgeSub: "18°",
    watermark: "vulf",
    darkInkOnSpine: false,
  },
  {
    id: "tupe",
    name: "Tupe Berry",
    shortName: "Tupe",
    swatchKey: "tupe",
    hue: 350,
    badgeTop: "TUPE",
    badgeSub: "350°",
    watermark: "tupe",
    darkInkOnSpine: false,
  },
  {
    id: "lohi",
    name: "Lohi Cyan",
    shortName: "Lohi",
    swatchKey: "lohi",
    hue: 206,
    badgeTop: "LOHI",
    badgeSub: "206°",
    watermark: "lohi",
    darkInkOnSpine: true,
  },
  {
    id: "la210",
    name: "Freeway 210",
    shortName: "LA-210",
    swatchKey: "emerald",
    hue: 152,
    badgeTop: "210",
    badgeSub: "152°",
    watermark: "210",
    darkInkOnSpine: true,
  },
  {
    id: "pool97",
    name: "Pool 97 Mint",
    shortName: "Pool 97",
    swatchKey: "pool",
    hue: 178,
    badgeTop: "FM97",
    badgeSub: "178°",
    watermark: "pool",
    darkInkOnSpine: true,
  },
  {
    id: "marigold",
    name: "Not Boring Gold",
    shortName: "Gold",
    swatchKey: "amber",
    hue: 78,
    badgeTop: "GOLD",
    badgeSub: "78°",
    watermark: "gold",
    darkInkOnSpine: true,
  },
];

const STORAGE_MODE_KEY = "detent-bs-mode";
const STORAGE_VOICE_KEY = "detent-bs-voice";
const STORAGE_MAX_MB_KEY = "detent-bs-max-mb";
const STORAGE_FLAT_KEY = "detent-bs-flat";

const VALID_VOICES = new Set<VoiceId>(SPINE_VOICES.map((v) => v.id));

function isVoiceId(value: unknown): value is VoiceId {
  return typeof value === "string" && VALID_VOICES.has(value as VoiceId);
}

function isThemeMode(value: unknown): value is ThemeMode {
  return value === "light" || value === "dark";
}

function hasChromeLocalStorage(): boolean {
  return typeof chrome !== "undefined" && Boolean(chrome.storage?.local);
}

/**
 * Synchronously hydrate data-mode and data-voice before React renders
 * (no inline scripts needed, fully compliant with MV3 CSP).
 */
export function hydrateThemeSync(): { mode: ThemeMode; voice: VoiceId } {
  let mode: ThemeMode = "light";
  let voice: VoiceId = "vulf";

  try {
    const savedMode = localStorage.getItem(STORAGE_MODE_KEY);
    if (isThemeMode(savedMode)) mode = savedMode;
    const savedVoice = localStorage.getItem(STORAGE_VOICE_KEY);
    if (isVoiceId(savedVoice)) voice = savedVoice;
  } catch {
    /* ignore storage errors */
  }

  document.documentElement.dataset.mode = mode;
  document.documentElement.dataset.voice = voice;
  return { mode, voice };
}

export function getVoiceMeta(voice: VoiceId): SpineVoice {
  return SPINE_VOICES.find((v) => v.id === voice) ?? SPINE_VOICES[0];
}

export function getRackSpineStyle(voice: VoiceId): React.CSSProperties {
  const meta = getVoiceMeta(voice);
  return {
    backgroundColor: `var(--color-ch-${meta.swatchKey})`,
    color: meta.darkInkOnSpine ? "var(--color-rack)" : "var(--color-rack-ink)",
  };
}

export function useDetentTheme() {
  const [mode, setModeState] = React.useState<ThemeMode>(() =>
    document.documentElement.dataset.mode === "dark" ? "dark" : "light"
  );
  const [voice, setVoiceState] = React.useState<VoiceId>(() => {
    const current = document.documentElement.dataset.voice;
    return isVoiceId(current) ? current : "vulf";
  });

  React.useEffect(() => {
    if (!hasChromeLocalStorage()) return;

    chrome.storage.local
      .get([STORAGE_MODE_KEY, STORAGE_VOICE_KEY])
      .then((res) => {
        if (isThemeMode(res[STORAGE_MODE_KEY])) {
          setModeState(res[STORAGE_MODE_KEY]);
          document.documentElement.dataset.mode = res[STORAGE_MODE_KEY];
        }
        if (isVoiceId(res[STORAGE_VOICE_KEY])) {
          setVoiceState(res[STORAGE_VOICE_KEY]);
          document.documentElement.dataset.voice = res[STORAGE_VOICE_KEY];
        }
      })
      .catch(() => {});

    const onChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string
    ) => {
      if (area !== "local") return;
      if (changes[STORAGE_MODE_KEY] && isThemeMode(changes[STORAGE_MODE_KEY].newValue)) {
        const nextMode = changes[STORAGE_MODE_KEY].newValue;
        setModeState(nextMode);
        document.documentElement.dataset.mode = nextMode;
      }
      if (changes[STORAGE_VOICE_KEY] && isVoiceId(changes[STORAGE_VOICE_KEY].newValue)) {
        const nextVoice = changes[STORAGE_VOICE_KEY].newValue;
        setVoiceState(nextVoice);
        document.documentElement.dataset.voice = nextVoice;
      }
    };

    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, []);

  const setMode = React.useCallback((next: ThemeMode) => {
    setModeState(next);
    document.documentElement.dataset.mode = next;
    try {
      localStorage.setItem(STORAGE_MODE_KEY, next);
    } catch {
      /* ignore */
    }
    if (hasChromeLocalStorage()) {
      chrome.storage.local.set({ [STORAGE_MODE_KEY]: next }).catch(() => {});
    }
  }, []);

  const toggleMode = React.useCallback(() => {
    setMode(mode === "light" ? "dark" : "light");
  }, [mode, setMode]);

  const setVoice = React.useCallback((next: VoiceId) => {
    setVoiceState(next);
    document.documentElement.dataset.voice = next;
    try {
      localStorage.setItem(STORAGE_VOICE_KEY, next);
    } catch {
      /* ignore */
    }
    if (hasChromeLocalStorage()) {
      chrome.storage.local.set({ [STORAGE_VOICE_KEY]: next }).catch(() => {});
    }
  }, []);

  const cycleVoice = React.useCallback(() => {
    const idx = SPINE_VOICES.findIndex((v) => v.id === voice);
    const next = SPINE_VOICES[(idx + 1) % SPINE_VOICES.length];
    setVoice(next.id);
  }, [voice, setVoice]);

  return {
    mode,
    voice,
    voiceMeta: getVoiceMeta(voice),
    setMode,
    toggleMode,
    setVoice,
    cycleVoice,
  };
}

export async function loadSavedMaxFileSizeMB(): Promise<number> {
  if (hasChromeLocalStorage()) {
    try {
      const res = await chrome.storage.local.get(STORAGE_MAX_MB_KEY);
      const val = Number(res[STORAGE_MAX_MB_KEY]);
      if (Number.isFinite(val) && val >= 0) return val;
    } catch {
      /* ignore */
    }
  }
  try {
    const raw = localStorage.getItem(STORAGE_MAX_MB_KEY);
    if (raw !== null) {
      const val = Number(raw);
      if (Number.isFinite(val) && val >= 0) return val;
    }
  } catch {
    /* ignore */
  }
  return 100;
}

export function saveMaxFileSizeMB(mb: number): void {
  const safe = Number.isFinite(mb) && mb >= 0 ? mb : 0;
  try {
    localStorage.setItem(STORAGE_MAX_MB_KEY, String(safe));
  } catch {
    /* ignore */
  }
  if (hasChromeLocalStorage()) {
    chrome.storage.local.set({ [STORAGE_MAX_MB_KEY]: safe }).catch(() => {});
  }
}

export async function loadSavedFlatMode(): Promise<boolean> {
  if (hasChromeLocalStorage()) {
    try {
      const res = await chrome.storage.local.get(STORAGE_FLAT_KEY);
      if (typeof res[STORAGE_FLAT_KEY] === "boolean") {
        return res[STORAGE_FLAT_KEY];
      }
    } catch {
      /* ignore */
    }
  }
  try {
    const raw = localStorage.getItem(STORAGE_FLAT_KEY);
    if (raw === "true" || raw === "false") return raw === "true";
  } catch {
    /* ignore */
  }
  return false;
}

export function saveFlatMode(flat: boolean): void {
  try {
    localStorage.setItem(STORAGE_FLAT_KEY, String(flat));
  } catch {
    /* ignore */
  }
  if (hasChromeLocalStorage()) {
    chrome.storage.local.set({ [STORAGE_FLAT_KEY]: flat }).catch(() => {});
  }
}
