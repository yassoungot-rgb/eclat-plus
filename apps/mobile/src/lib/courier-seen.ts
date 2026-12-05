import { sessionGet, sessionSet } from './session-store';

const KEY = 'eclat_plus_courier_seen_delivery_ids';

export async function loadSeenDeliveryIds(): Promise<Set<string>> {
  const raw = await sessionGet(KEY);
  if (!raw) return new Set();
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((x): x is string => typeof x === 'string'));
  } catch {
    return new Set();
  }
}

export async function saveSeenDeliveryIds(ids: Set<string>): Promise<void> {
  // Cap growth — keep most recent-ish ids by insertion order truncation.
  const list = [...ids];
  const trimmed = list.length > 400 ? list.slice(list.length - 400) : list;
  await sessionSet(KEY, JSON.stringify(trimmed));
}

/** New = assigned to courier and never acknowledged on this device. */
export function countNewDeliveries(
  deliveries: { id: string }[],
  seen: Set<string>,
): number {
  if (seen.size === 0) return 0; // first load: don't flood; seed as seen
  return deliveries.filter((d) => !seen.has(d.id)).length;
}

export function markAllSeen(
  deliveries: { id: string }[],
  seen: Set<string>,
): Set<string> {
  const next = new Set(seen);
  for (const d of deliveries) next.add(d.id);
  return next;
}
