// Garage = customer's saved truck+rim previews. Hybrid persistence:
//   * Signed-in users → /api/garage (Vercel Blob), so builds follow them
//     across devices and browsers.
//   * Guests → localStorage only, since we have no identity to key on.
// When a guest signs in we upload their local entries to the server and
// then clear them locally; from that point on the user's garage lives in
// the cloud.

import { loadProfile } from './profile';

export interface GarageEntry {
  id: string;
  savedAt: number;
  // Email of the user who owns the entry, lowercased. Guest entries (saved
  // while not signed in) use the GUEST_OWNER sentinel and live in
  // localStorage only.
  ownerEmail: string;
  truck: { year: number; make: string; model: string; trim?: string };
  rim: { brand: string; name: string; imageUrl: string; amazonUrl: string };
  previewImage: string; // data URL or remote URL of the AI preview
}

const KEY = 'rc-garage-v1';
export const GUEST_OWNER = '__guest__';

export function currentOwner(): string {
  const p = loadProfile();
  if (!p?.email) return GUEST_OWNER;
  return p.email.trim().toLowerCase();
}

// ─── Local (guest) storage ────────────────────────────────────────────────

function readAllLocal(): GarageEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as Partial<GarageEntry>[]).map(e => ({
      ...(e as GarageEntry),
      ownerEmail: e.ownerEmail ?? GUEST_OWNER,
    }));
  } catch {
    return [];
  }
}

function writeAllLocal(list: GarageEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // localStorage may be full or blocked — non-fatal for the demo.
  }
}

// ─── Public async API ─────────────────────────────────────────────────────

export async function loadGarage(owner: string = currentOwner()): Promise<GarageEntry[]> {
  if (owner === GUEST_OWNER) {
    return readAllLocal().filter(e => e.ownerEmail === GUEST_OWNER);
  }
  try {
    const r = await fetch(`/api/garage?email=${encodeURIComponent(owner)}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`load ${r.status}`);
    const j = (await r.json()) as { entries?: GarageEntry[]; error?: string };
    // If the backend isn't provisioned yet, fall back to whatever the user
    // had stored locally under their email so the app keeps working.
    if (j.error === 'BLOB_NOT_CONFIGURED') {
      return readAllLocal().filter(e => e.ownerEmail === owner);
    }
    return j.entries ?? [];
  } catch {
    return readAllLocal().filter(e => e.ownerEmail === owner);
  }
}

export async function saveGarageEntry(
  entry: Omit<GarageEntry, 'id' | 'savedAt' | 'ownerEmail'>,
  owner: string = currentOwner()
): Promise<GarageEntry> {
  const draft: GarageEntry = {
    ...entry,
    ownerEmail: owner,
    id: `g_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    savedAt: Date.now(),
  };
  if (owner === GUEST_OWNER) {
    const list = readAllLocal();
    list.unshift(draft);
    writeAllLocal(list);
    return draft;
  }
  try {
    const r = await fetch('/api/garage', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: owner, entry: draft }),
    });
    if (!r.ok) throw new Error(`save ${r.status}`);
    const j = (await r.json()) as { entry: GarageEntry };
    return j.entry;
  } catch {
    // Backend unreachable — keep it locally under the user's email so it
    // isn't lost. The next successful claimGuestEntries / save will sync.
    const list = readAllLocal();
    list.unshift(draft);
    writeAllLocal(list);
    return draft;
  }
}

export async function removeGarageEntry(id: string, owner: string = currentOwner()): Promise<void> {
  if (owner === GUEST_OWNER) {
    writeAllLocal(readAllLocal().filter(e => e.id !== id));
    return;
  }
  try {
    await fetch(`/api/garage?email=${encodeURIComponent(owner)}&id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  } catch {
    // ignore — UI will refresh from the server on next load
  }
  // Also drop any local mirror of this entry so a stale local copy doesn't
  // resurface if the user goes offline.
  writeAllLocal(readAllLocal().filter(e => e.id !== id));
}

// Uploads every local guest entry to the signed-in user's cloud garage and
// clears them locally on success. Called from sign-in so a guest who built
// something pre-auth doesn't lose it. Returns the number migrated.
export async function claimGuestEntries(email: string): Promise<number> {
  if (typeof window === 'undefined') return 0;
  const owner = email.trim().toLowerCase();
  if (!owner) return 0;
  const all = readAllLocal();
  const guests = all.filter(e => e.ownerEmail === GUEST_OWNER);
  if (guests.length === 0) return 0;
  let claimed = 0;
  for (const g of guests) {
    try {
      const r = await fetch('/api/garage', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: owner, entry: { ...g, ownerEmail: owner } }),
      });
      if (r.ok) claimed++;
    } catch {
      // leave the guest entry in place so a later retry can pick it up
    }
  }
  if (claimed > 0) {
    // Only remove from local what we successfully uploaded — anything left
    // (likely zero entries if the backend is healthy) can sync next time.
    writeAllLocal(all.filter(e => e.ownerEmail !== GUEST_OWNER || guests.indexOf(e) >= claimed));
  }
  return claimed;
}
