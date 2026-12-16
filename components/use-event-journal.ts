"use client";

import type { Article } from "../lib/news";
import { useSyncExternalStore } from "react";

type Source = { title: string; url: string; savedAt?: number };
type SavedBasket = { event: string; budgetCents: number; resultCents: number; outcomes?: Record<number, boolean>; savedAt: number };
export type FeedPost = { id: string; event: string; text: string; url?: string; createdAt?: number };
type Journal = {
  followed: string[];
  publishers: string[];
  savedNews: Record<string, Article>;
  sources: Record<string, Source[]>;
  notes: Record<string, string[]>;
  picks: Record<string, "YES" | "NO">;
  forecasts: Record<string, number>;
  baskets: Record<string, SavedBasket>;
  posts: FeedPost[];
  likedPosts: Record<string, boolean>;
  savedPosts: Record<string, boolean>;
  replies: Record<string, string[]>;
};

const key = "bunnywallet.event-journal.v1";
const changeEvent = "bunnywallet:event-journal";
const empty: Journal = {
  followed: [], publishers: [], savedNews: {}, picks: {}, sources: {}, notes: {}, forecasts: {}, baskets: {},
  posts: [], likedPosts: {}, savedPosts: {}, replies: {},
};
let lastRaw: string | null = null;
let lastSnapshot = empty;

function snapshot(): Journal {
  try {
    const raw = localStorage.getItem(key);
    if (raw !== lastRaw) {
      lastSnapshot = raw ? { ...empty, ...JSON.parse(raw) } : empty;
      lastRaw = raw;
    }
  } catch {
    return empty;
  }
  return lastSnapshot;
}

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(changeEvent, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(changeEvent, listener);
  };
}

export function useEventJournal() {
  const journal = useSyncExternalStore(subscribe, snapshot, () => empty);

  function update(change: (previous: Journal) => Journal) {
    try {
      localStorage.setItem(key, JSON.stringify(change(snapshot())));
      window.dispatchEvent(new Event(changeEvent));
      return true;
    } catch {
      return false;
    }
  }

  return { journal, update };
}
