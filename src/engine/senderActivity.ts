export interface SenderActivityEntry {
  name: string;
  rgb: string;
  count: number;
  lastLaunchAt: number;
  collapsed: boolean;
}

export interface SenderLaunchDecision {
  showSkyTag: boolean;
  collapsed: boolean;
  justCollapsed: boolean;
  count: number;
}

export interface SenderActivityOptions {
  collapseWindowMs?: number;
  idleTtlMs?: number;
  maxVisible?: number;
}

const DEFAULT_COLLAPSE_WINDOW_MS = 3200;
const DEFAULT_IDLE_TTL_MS = 3800;
const DEFAULT_MAX_VISIBLE = 4;

function normalizeName(raw: string): string {
  return raw.trim().slice(0, 18);
}

export class SenderActivityTracker {
  private readonly collapseWindowMs: number;
  private readonly idleTtlMs: number;
  private readonly maxVisible: number;
  private readonly entries = new Map<string, SenderActivityEntry>();

  constructor(options: SenderActivityOptions = {}) {
    this.collapseWindowMs = options.collapseWindowMs ?? DEFAULT_COLLAPSE_WINDOW_MS;
    this.idleTtlMs = options.idleTtlMs ?? DEFAULT_IDLE_TTL_MS;
    this.maxVisible = options.maxVisible ?? DEFAULT_MAX_VISIBLE;
  }

  recordLaunch(senderName: string, rgb: string, nowMs = Date.now()): SenderLaunchDecision {
    const name = normalizeName(senderName);
    if (!name) {
      return { showSkyTag: false, collapsed: false, justCollapsed: false, count: 0 };
    }

    this.prune(nowMs);

    const existing = this.entries.get(name);
    if (existing && nowMs - existing.lastLaunchAt <= this.collapseWindowMs) {
      const justCollapsed = !existing.collapsed;
      existing.count += 1;
      existing.lastLaunchAt = nowMs;
      existing.rgb = rgb;
      existing.collapsed = true;
      return {
        showSkyTag: false,
        collapsed: true,
        justCollapsed,
        count: existing.count
      };
    }

    this.entries.set(name, {
      name,
      rgb,
      count: 1,
      lastLaunchAt: nowMs,
      collapsed: false
    });
    return {
      showSkyTag: true,
      collapsed: false,
      justCollapsed: false,
      count: 1
    };
  }

  prune(nowMs = Date.now()): boolean {
    let removed = false;
    for (const [key, entry] of this.entries) {
      if (nowMs - entry.lastLaunchAt > this.idleTtlMs) {
        this.entries.delete(key);
        removed = true;
      }
    }
    return removed;
  }

  getVisibleCollapsed(nowMs = Date.now()): SenderActivityEntry[] {
    this.prune(nowMs);
    return Array.from(this.entries.values())
      .filter((entry) => entry.collapsed)
      .sort((a, b) => b.lastLaunchAt - a.lastLaunchAt)
      .slice(0, this.maxVisible)
      .map((entry) => ({ ...entry }));
  }

  getNextExpiryMs(nowMs = Date.now()): number | null {
    this.prune(nowMs);
    let minRemaining: number | null = null;
    for (const entry of this.entries.values()) {
      if (!entry.collapsed) continue;
      const remaining = Math.max(0, entry.lastLaunchAt + this.idleTtlMs - nowMs);
      if (minRemaining === null || remaining < minRemaining) {
        minRemaining = remaining;
      }
    }
    return minRemaining;
  }

  clear(): void {
    this.entries.clear();
  }
}
