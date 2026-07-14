'use client';

import { useEffect, useState } from 'react';
import { loadGarage, removeGarageEntry, GarageEntry, GUEST_OWNER, currentOwner } from '@/lib/garage';
import { firstName, loadProfile, Profile } from '@/lib/profile';

interface Props {
  onBack: () => void;
  onAdd: () => void;
  onSignIn?: () => void;
}

export default function GarageStep({ onBack, onAdd, onSignIn }: Props) {
  const [entries, setEntries] = useState<GarageEntry[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  // loadGarage hits the network when the user is signed in (cross-device
  // sync via /api/garage), and falls back to localStorage for guests. The
  // useEffect keeps it simple: load on mount, render whatever comes back.
  useEffect(() => {
    setProfile(loadProfile());
    let cancelled = false;
    (async () => {
      setLoading(true);
      const list = await loadGarage();
      if (!cancelled) {
        setEntries(list);
        setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const remove = async (id: string) => {
    // Optimistic update so the card disappears immediately; the network
    // delete catches up in the background.
    setEntries(prev => prev.filter(e => e.id !== id));
    await removeGarageEntry(id);
  };

  const isGuest = currentOwner() === GUEST_OWNER;
  const headerLabel = profile ? `${firstName(profile)}'s Garage` : 'Guest Garage';

  return (
    <div className="max-w-2xl mx-auto">
      <div className="flex items-center justify-between mb-5">
        <div>
          <p className="eyebrow mb-1">{profile ? `Signed in as ${profile.email}` : 'Not signed in'}</p>
          <h1
            className="font-bold text-3xl tracking-[0.04em]"
            style={{ fontFamily: 'var(--font-bebas), Bebas Neue, sans-serif' }}
          >
            {headerLabel.toUpperCase()}
          </h1>
        </div>
        <button
          onClick={onAdd}
          className="w-10 h-10 rounded-full flex items-center justify-center text-xl font-bold"
          style={{ background: '#d4f54d22', color: 'var(--accent)' }}
          aria-label="Add new build"
        >
          +
        </button>
      </div>

      {/* Guest-mode banner. Reminds the user that builds saved without signing
          in stay on this device only and can't be retrieved if they switch
          phones or clear the browser. */}
      {isGuest && onSignIn && (
        <div
          className="rounded-xl p-3 mb-4 flex items-center justify-between gap-3"
          style={{ background: '#d4f54d11', border: '1px solid #d4f54d33' }}
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
              You&apos;re browsing as a guest
            </p>
            <p className="text-[11px]" style={{ color: '#9aa56a' }}>
              Sign in so your garage follows you across devices.
            </p>
          </div>
          <button
            onClick={onSignIn}
            className="px-3 py-2 rounded-lg text-[11px] font-semibold tracking-[0.16em] uppercase shrink-0"
            style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
          >
            Sign In
          </button>
        </div>
      )}

      {loading ? (
        <div
          className="rounded-2xl p-8 text-center"
          style={{ background: '#1a1a1a', border: '1px solid #252525' }}
        >
          <p className="text-xs uppercase tracking-[0.18em]" style={{ color: 'var(--accent)' }}>
            Loading garage…
          </p>
        </div>
      ) : entries.length === 0 ? (
        <div
          className="rounded-2xl p-8 text-center"
          style={{ background: '#1a1a1a', border: '1px solid #252525' }}
        >
          <p className="text-sm mb-1" style={{ color: '#aaa' }}>
            No saved builds yet.
          </p>
          <p className="text-xs mb-5" style={{ color: '#666' }}>
            Generate a preview and tap <span style={{ color: 'var(--accent)' }}>Save to Garage</span>.
          </p>
          <button
            onClick={onAdd}
            className="px-5 py-3 rounded-xl text-xs font-semibold tracking-[0.18em] uppercase"
            style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
          >
            Start a Build
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {entries.map(g => (
            <div
              key={g.id}
              className="rounded-2xl overflow-hidden"
              style={{ background: '#1a1a1a', border: '1px solid #252525' }}
            >
              {/* Letterbox the preview on black with object-contain so the
                  full truck + rim is visible. The fixed-height + object-cover
                  pattern was clipping the cab/bed on wider photos. Truck
                  label moves below the image so it doesn't obscure anything. */}
              <div className="bg-black" style={{ maxHeight: 320 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={g.previewImage}
                  alt={`${g.truck.make} ${g.truck.model}`}
                  className="block w-full h-auto"
                  style={{ maxHeight: 320, objectFit: 'contain' }}
                />
              </div>
              <div className="px-4 pt-3">
                <p className="font-bold text-sm">
                  {g.truck.year} {g.truck.make} {g.truck.model}
                </p>
                {g.truck.trim && (
                  <p className="text-xs" style={{ color: '#aaa' }}>{g.truck.trim}</p>
                )}
              </div>
              <div className="p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-[0.12em]" style={{ color: '#666' }}>
                    Rim
                  </p>
                  <p className="text-sm font-medium truncate">
                    {g.rim.brand} · {g.rim.name}
                  </p>
                </div>
                <div className="flex gap-2 shrink-0">
                  <a
                    href={g.rim.amazonUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold"
                    style={{ background: '#252525', color: '#fff' }}
                  >
                    BUY
                  </a>
                  <button
                    onClick={() => remove(g.id)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold"
                    style={{ background: '#d4f54d22', color: 'var(--accent)' }}
                  >
                    REMOVE
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-8 flex justify-center">
        <button
          onClick={onBack}
          className="text-xs tracking-[0.18em] uppercase"
          style={{ color: '#666' }}
        >
          ← Back to Configurator
        </button>
      </div>
    </div>
  );
}
