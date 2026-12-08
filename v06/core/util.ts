// Pure helpers: canonical JSON, a portable hash (no Node crypto, so the core bundles), clone.
export function canon(x: unknown): string {
  if (x === undefined) return "null";
  if (x === null || typeof x !== "object") return JSON.stringify(x);
  if (Array.isArray(x)) return "[" + x.map(canon).join(",") + "]";
  const o = x as Record<string, unknown>;
  const keys = Object.keys(o).filter((k) => o[k] !== undefined).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canon(o[k])).join(",") + "}";
}

/** Two independent 32-bit mixers (murmur-style) over UTF-16 code units, rendered as 12 hex chars. */
export function hash(x: unknown): string {
  const s = typeof x === "string" ? x : canon(x);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57, h3 = 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
    h3 = Math.imul(h3 + c, 2246822519) ^ (h3 >>> 15);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  h3 = Math.imul(h3 ^ (h3 >>> 16), 3266489909);
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, "0");
  return (hex(h1) + hex(h2 ^ h3)).slice(0, 12);
}

export const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
// Insertion order: deterministic (the reducer is deterministic) and O(n). Callers needing a canonical order sort explicitly.
export const keys = <T>(d: Record<string, T>): string[] => Object.keys(d);
export const values = <T>(d: Record<string, T>): T[] => Object.values(d);
export const last = <T>(a: T[] | undefined): T | undefined => (a && a.length ? a[a.length - 1] : undefined);
export const uniq = <T>(a: T[]): T[] => [...new Set(a)];
export const sortedUniq = (a: string[]): string[] => uniq(a).sort();

/** Normalize a path: reject traversal, aliases and non-absolute paths. Returns undefined when illegal. */
export function normPath(p: string): string | undefined {
  if (typeof p !== "string" || !p.startsWith("/")) return undefined;
  if (p.includes("\\") || p.includes("\0")) return undefined;
  const parts = p.split("/").filter((x) => x.length > 0);
  for (const part of parts) if (part === "." || part === "..") return undefined;
  return "/" + parts.join("/");
}
export const pathWithin = (child: string, root: string): boolean => child === root || child.startsWith(root === "/" ? "/" : root + "/");
