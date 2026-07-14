// Lightweight client-side "profile" for the demo. Stored in localStorage so we
// can personalize the landing screen ("Welcome back, Mike") without standing
// up real auth. A future SSO/OAuth flow would replace this module wholesale.

export interface Profile {
  name: string;
  email: string;
  signedInAt: number;
}

const KEY = 'rc-profile-v1';

export function loadProfile(): Profile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Profile;
    if (!p?.name) return null;
    return p;
  } catch {
    return null;
  }
}

export function saveProfile(p: Omit<Profile, 'signedInAt'>): Profile {
  const full: Profile = { ...p, signedInAt: Date.now() };
  if (typeof window === 'undefined') return full;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(full));
  } catch {
    // ignore
  }
  return full;
}

export function clearProfile(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}

// "Mike Anderson" -> "Mike", "mike@x.com" -> "mike". Used when only an email
// is provided.
export function firstName(p: Profile): string {
  if (p.name) return p.name.split(/\s+/)[0];
  return p.email.split('@')[0];
}
