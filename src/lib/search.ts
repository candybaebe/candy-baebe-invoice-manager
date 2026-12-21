/** Makes user text safe to embed in a PostgREST `or=(...ilike...)` filter. */
export function sanitizeSearch(q: string | undefined | null): string {
  return (q ?? "").replace(/[,()%*\\:."']/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

export function firstParam(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}
