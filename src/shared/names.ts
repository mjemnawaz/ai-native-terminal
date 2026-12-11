/** Smallest "<prefix> N" (N >= 1) not already used by an existing tab name. */
export function nextName(existing: readonly string[], prefix = 'Shell'): string {
  const used = new Set(existing.map((n) => n.trim()))
  let n = 1
  while (used.has(`${prefix} ${n}`)) n++
  return `${prefix} ${n}`
}
