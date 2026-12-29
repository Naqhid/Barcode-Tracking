import { useCallback, useEffect, useState } from 'react';

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
  return j as T;
}

export const api = {
  get: <T,>(path: string) => req<T>('GET', path),
  post: <T,>(path: string, body: unknown) => req<T>('POST', path, body),
  put: <T,>(path: string, body: unknown) => req<T>('PUT', path, body),
  del: <T,>(path: string) => req<T>('DELETE', path),
};

/** Load a GET endpoint; call reload() to fetch again. Pass null to skip. */
export function useFetch<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let live = true;
    api.get<T>(path).then((d) => live && setData(d)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [path, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, reload };
}
