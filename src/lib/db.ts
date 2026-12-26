"use client";

import { createStore, get, set, del, keys, getMany, clear } from "idb-keyval";
import type { ChatMessage, DocRecord, StoredChunks } from "./types";

// Everything is persisted in IndexedDB in the user's own browser profile.
const docsStore = typeof indexedDB !== "undefined" ? createStore("localmind-docs", "docs") : undefined;
const chunksStore = typeof indexedDB !== "undefined" ? createStore("localmind-chunks", "chunks") : undefined;
const chatStore = typeof indexedDB !== "undefined" ? createStore("localmind-chat", "chat") : undefined;

export async function saveDoc(doc: DocRecord, chunks: StoredChunks): Promise<void> {
  await set(doc.id, chunks, chunksStore);
  await set(doc.id, doc, docsStore);
}

export async function loadAll(): Promise<{ docs: DocRecord[]; chunks: StoredChunks[] }> {
  const ids = (await keys(docsStore)) as string[];
  const docs = ((await getMany(ids, docsStore)) as (DocRecord | undefined)[]).filter(Boolean) as DocRecord[];
  const chunks = ((await getMany(ids, chunksStore)) as (StoredChunks | undefined)[]).filter(Boolean) as StoredChunks[];
  docs.sort((a, b) => a.addedAt - b.addedAt);
  return { docs, chunks };
}

export async function deleteDoc(id: string): Promise<void> {
  await del(id, docsStore);
  await del(id, chunksStore);
}

export async function clearDocs(): Promise<void> {
  await clear(docsStore);
  await clear(chunksStore);
}

export async function loadChat(): Promise<ChatMessage[]> {
  return ((await get("messages", chatStore)) as ChatMessage[] | undefined) ?? [];
}

export async function saveChat(messages: ChatMessage[]): Promise<void> {
  await set("messages", messages, chatStore);
}

export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
