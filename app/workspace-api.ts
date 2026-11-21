import { createContext, useContext, useEffect, useState } from "react";

export const NamespaceBase = createContext("/api/v1/console/namespaces");
export const useNamespaceBase = () => useContext(NamespaceBase);

export async function request<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const response = await fetch(path, { cache: "no-store", ...options });
  if (!response.ok) {
    const message = await response.text();
    let detail;
    try {
      detail = JSON.parse(message).detail;
    } catch {
      /* SDK plain text */
    }
    throw Error(
      typeof detail === "string"
        ? detail
        : message || `HTTP ${response.status}`,
    );
  }
  return response.json();
}

export function useWorkspace<T>(
  path: string | null,
  revision: number,
): { value?: T; error?: string } {
  const base = useNamespaceBase();
  const key = JSON.stringify([base, path, revision]);
  const [state, set] = useState<{
    key: string;
    path: string;
    value?: T;
    error?: string;
  }>();
  useEffect(() => {
    if (!path && path !== "") return;
    const controller = new AbortController();
    request<T>(base + path, { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) set({ key, path, value });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          set({ key, path, error: error.message });
      });
    return () => controller.abort();
  }, [key, path, base]);
  return state &&
    (state.key === key || (path === "?workflow=true" && state.path === path))
    ? state
    : {};
}
