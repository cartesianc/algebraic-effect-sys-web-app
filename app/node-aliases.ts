import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { request, useNamespaceBase } from "./workspace-api";

const preference = "agedDonkey.showNodeAliases";
function subscribePreference(changed: () => void) {
  window.addEventListener("storage", changed);
  window.addEventListener(preference, changed);
  return () => {
    window.removeEventListener("storage", changed);
    window.removeEventListener(preference, changed);
  };
}

export type CardTranslation = { alias: string; locked: boolean; revision: string; pending: boolean };
const emptyCards = new Map<string, CardTranslation>();
const originalName = (id: string) => id.startsWith("asset:") ? id.slice(6) : id;
export const AliasContext = createContext({
  nameFor: originalName,
  namespace: "",
  cards: emptyCards,
  refresh: () => {},
});

export const useEffectName = () => useContext(AliasContext).nameFor;

// Asset contracts can have the same spelling as a registered Effect.
export function nodeLabel(node: { id: string; label: string }, nameFor: (name: string) => string) {
  return nameFor(node.id.startsWith("asset:") ? node.id : node.label);
}

export function useNodeAliases(namespace: string, defaultEnabled = false) {
  const base = useNamespaceBase();
  const preferenceValue = useSyncExternalStore(subscribePreference, () => localStorage.getItem(preference), () => null);
  const enabled = preferenceValue === null ? defaultEnabled : preferenceValue === "true";
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<{ url: string; cards: Map<string, CardTranslation> }>();
  const [failedUrl, setFailedUrl] = useState("");
  const url = base && namespace ? base + "/" + encodeURIComponent(namespace) + "/translations/cards" : "";
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      let delay = 8000;
      try {
        const aliases = await request<Record<string, CardTranslation>>(url, { signal: controller.signal });
        if (controller.signal.aborted) return;
        const pairs = Object.entries(aliases);
        if (pairs.some(([, card]) => card.pending)) delay = 1000;
        setSnapshot(previous => previous?.url === url && previous.cards.size === pairs.length &&
          pairs.every(([key, value]) => {
            const old = previous.cards.get(key);
            return old?.revision === value.revision && old.pending === value.pending;
          })
          ? previous : { url, cards: new Map(pairs) });
        setFailedUrl("");
      } catch {
        if (!controller.signal.aborted) setFailedUrl(url);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(read, delay);
      }
    }
    void read();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [url, revision]);
  const cards = snapshot?.url === url ? snapshot.cards : emptyCards;
  const nameFor = useCallback((name: string) => {
    if (enabled && name === "Root") return "起点";
    return (enabled && cards.get(name)?.alias) || originalName(name);
  }, [enabled, cards]);
  const refresh = useCallback(() => setRevision(n => n + 1), []);
  function toggle() {
    localStorage.setItem(preference, String(!enabled));
    window.dispatchEvent(new Event(preference));
  }
  return { enabled, toggle, nameFor, cards, namespace, refresh, failed: !!url && failedUrl === url };
}
