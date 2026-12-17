import type { StoryState } from './storyRuntime';

export interface SavePayload {
  story: string;
  savedAt: string;
  state: StoryState;
}

const STORAGE_PREFIX = 'hollow_ward_save_slot_';

export class SaveManager {
  private key(slot = 1): string {
    return `${STORAGE_PREFIX}${slot}`;
  }

  hasSave(slot = 1): boolean {
    try {
      return localStorage.getItem(this.key(slot)) !== null;
    } catch {
      return false;
    }
  }

  save(state: StoryState, storyId = 'the_demon', slot = 1): void {
    try {
      const payload: SavePayload = {
        story: storyId,
        savedAt: new Date().toISOString(),
        state,
      };
      localStorage.setItem(this.key(slot), JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors in restricted environments
    }
  }

  load(slot = 1): SavePayload | null {
    try {
      const raw = localStorage.getItem(this.key(slot));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SavePayload;
      if (parsed && typeof parsed.state === 'object' && parsed.state !== null) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }
}
