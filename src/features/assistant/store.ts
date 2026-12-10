"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

/**
 * The assistant's state in the browser. Whether the bot button is shown and where it was dragged are kept on this device
 * (localStorage); the conversation is kept only for this browser tab (sessionStorage), and report files only in memory.
 */

export interface ChatFile {
  name: string;
  mime: string;
  base64: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  files?: ChatFile[];
  /** Tap-to-answer buttons under the reply. */
  choices?: string[];
  error?: boolean;
}

/** Distance of the bot button from the right and bottom edges of the window, in pixels. */
export interface BotPosition {
  right: number;
  bottom: number;
}

export const DEFAULT_POSITION: BotPosition = { right: 20, bottom: 24 };

interface PlaceState {
  shown: boolean;
  open: boolean;
  pos: BotPosition;
  setShown: (shown: boolean) => void;
  setOpen: (open: boolean) => void;
  setPos: (pos: BotPosition) => void;
}

export const useAssistantPlace = create<PlaceState>()(
  persist(
    (set) => ({
      shown: false,
      open: false,
      pos: DEFAULT_POSITION,
      setShown: (shown) => set(shown ? { shown } : { shown, open: false }),
      setOpen: (open) => set({ open }),
      setPos: (pos) => set({ pos }),
    }),
    // Read after the page has loaded (see AssistantWidget), so the server and the browser draw the same first screen.
    { name: "rikash-assistant", storage: createJSONStorage(() => localStorage), partialize: (s) => ({ shown: s.shown, pos: s.pos }), skipHydration: true },
  ),
);

interface ChatState {
  messages: ChatMessage[];
  add: (m: ChatMessage) => void;
  clear: () => void;
}

export const useAssistantChat = create<ChatState>()(
  persist(
    (set) => ({
      messages: [],
      add: (m) => set((s) => ({ messages: [...s.messages, m].slice(-60) })),
      clear: () => set({ messages: [] }),
    }),
    {
      name: "rikash-assistant-chat",
      storage: createJSONStorage(() => sessionStorage),
      // Files can be large: they are not saved, only their names are kept in the text.
      partialize: (s) => ({ messages: s.messages.map(({ files, ...m }) => (files?.length ? { ...m, content: `${m.content}\n\n(File: ${files.map((f) => f.name).join(", ")})` } : m)) }),
      skipHydration: true,
    },
  ),
);
