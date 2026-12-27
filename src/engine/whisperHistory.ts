export interface WhisperEntry {
  id: string;
  text: string;
  senderName: string;
  isSelf: boolean;
  timestamp: number;
}

const MAX_WHISPER_LENGTH = 60;
const DEFAULT_MAX_ENTRIES = 10;

/**
 * Scales bubble display duration smoothly between 5500ms and 8200ms
 * so longer Thai whispers stay comfortable to read on mobile.
 */
export function computeWhisperDurationMs(text: string): number {
  const len = text.trim().length;
  return Math.min(8200, Math.max(5500, 5200 + len * 48));
}

/**
 * Pure session-only ephemeral whisper buffer & unread counter.
 */
export class WhisperHistory {
  private readonly maxEntries: number;
  private entries: WhisperEntry[] = [];
  private unreadCount = 0;
  private seq = 0;

  constructor(maxEntries = DEFAULT_MAX_ENTRIES) {
    this.maxEntries = Math.max(1, maxEntries);
  }

  record(
    text: string,
    senderName: string,
    isSelf: boolean,
    isBarOpen: boolean,
    nowMs = Date.now()
  ): WhisperEntry | null {
    const cleanText = text.trim().slice(0, MAX_WHISPER_LENGTH);
    if (!cleanText) return null;

    const entry: WhisperEntry = {
      id: `w-${nowMs.toString(36)}-${++this.seq}`,
      text: cleanText,
      senderName: senderName.trim().slice(0, 18),
      isSelf,
      timestamp: nowMs
    };

    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.splice(0, this.entries.length - this.maxEntries);
    }

    if (!isSelf && !isBarOpen) {
      this.unreadCount++;
    }

    return entry;
  }

  markRead(): void {
    this.unreadCount = 0;
  }

  getUnreadCount(): number {
    return this.unreadCount;
  }

  getEntries(): readonly WhisperEntry[] {
    return this.entries;
  }

  remove(id: string): boolean {
    const idx = this.entries.findIndex((e) => e.id === id);
    if (idx === -1) return false;
    this.entries.splice(idx, 1);
    return true;
  }

  clear(): void {
    this.entries = [];
    this.unreadCount = 0;
  }
}
