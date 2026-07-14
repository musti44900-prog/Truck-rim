'use client';

import { useEffect, useState } from 'react';
import { clearProfile, firstName, loadProfile, Profile, saveProfile } from '@/lib/profile';
import { claimGuestEntries } from '@/lib/garage';

interface Props {
  onStart: () => void;
  onGarage: () => void;
  // When true, the sign-in modal pops open as soon as the landing renders.
  // Used when another screen (e.g. the guest-mode garage banner) routes the
  // user back here to authenticate.
  autoOpenSignIn?: boolean;
  onSignInHandled?: () => void;
}

// First screen: hero brand statement + GET STARTED. SIGN IN opens a small
// inline form that stores {name, email} in localStorage; on subsequent visits
// the hero greets the user by name and the primary CTA flips to CONTINUE.
// This is a stand-in for real auth — kept self-contained so a future OAuth
// flow can swap it out without touching the rest of the funnel.
export default function LandingStep({ onStart, onGarage, autoOpenSignIn, onSignInHandled }: Props) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [signInOpen, setSignInOpen] = useState(false);

  useEffect(() => {
    setProfile(loadProfile());
  }, []);

  useEffect(() => {
    if (autoOpenSignIn) {
      setSignInOpen(true);
      onSignInHandled?.();
    }
  }, [autoOpenSignIn, onSignInHandled]);

  const handleSignIn = (name: string, email: string) => {
    const p = saveProfile({ name: name.trim(), email: email.trim() });
    // Upload any local guest builds to this user's cloud garage so they
    // show up on every device they sign into. Fire-and-forget: the modal
    // can close immediately, the upload finishes in the background.
    void claimGuestEntries(p.email);
    setProfile(p);
    setSignInOpen(false);
  };

  const handleSignOut = () => {
    clearProfile();
    setProfile(null);
  };

  return (
    <div className="relative min-h-[calc(100vh-65px)] overflow-hidden">
      {/* Background: layered dark gradient + lime corner glow to anchor the
          brand without needing a hero photo asset. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 20% 100%, rgba(212,245,77,0.18), transparent 55%), radial-gradient(circle at 80% 0%, rgba(212,245,77,0.06), transparent 50%), #0e0e0e',
        }}
      />
      <div className="absolute inset-0 opacity-[0.07] bg-[radial-gradient(circle,#d4f54d_1px,transparent_1px)] [background-size:28px_28px]" />
      <div
        className="absolute inset-0"
        style={{ background: 'linear-gradient(to bottom, transparent 30%, #0e0e0e 95%)' }}
      />

      <div className="relative max-w-2xl mx-auto px-6 pt-16 pb-12 min-h-[calc(100vh-65px)] flex flex-col justify-end">
        <p
          className="eyebrow mb-3"
          style={{ color: 'var(--accent)', letterSpacing: '0.22em' }}
        >
          {profile ? `Welcome back, ${firstName(profile)}` : 'AI Truck Configurator'}
        </p>
        <div
          className="leading-[0.95] tracking-[0.04em] mb-3"
          style={{
            fontFamily: 'var(--font-bebas), Bebas Neue, sans-serif',
            fontSize: 'clamp(72px, 14vw, 128px)',
            color: '#fff',
          }}
        >
          ROLLING<br />COAL
        </div>
        <p className="text-base mb-8 max-w-md" style={{ color: '#aaa' }}>
          {profile
            ? 'Your garage is one tap away.'
            : 'See the wheels. Live the dream.'}
        </p>

        <button
          onClick={onStart}
          className="w-full py-4 rounded-xl font-semibold text-sm tracking-[0.18em] uppercase mb-3"
          style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
        >
          {profile ? 'Continue Building' : 'Get Started'}
        </button>
        <button
          onClick={() => (profile ? handleSignOut() : setSignInOpen(true))}
          className="w-full py-4 rounded-xl font-semibold text-sm tracking-[0.18em] uppercase"
          style={{ background: 'transparent', color: '#fff', border: '1px solid #333' }}
        >
          {profile ? 'Sign Out' : 'Sign In'}
        </button>

        <button
          onClick={onGarage}
          className="mt-6 text-xs tracking-[0.18em] uppercase self-center"
          style={{ color: '#666' }}
        >
          My Garage →
        </button>
      </div>

      {signInOpen && (
        <SignInModal onClose={() => setSignInOpen(false)} onSubmit={handleSignIn} />
      )}
    </div>
  );
}

// Inline sign-in sheet. No backend — just captures a name + email so the
// hero can personalize on the next visit. Kept dead-simple on purpose so the
// experience reads as a polished demo without us shipping fake auth UX.
function SignInModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (name: string, email: string) => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const valid = name.trim().length >= 2 && /.+@.+\..+/.test(email);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.7)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl p-6"
        style={{ background: '#161616', border: '1px solid #2a2a2a' }}
        onClick={e => e.stopPropagation()}
      >
        <p className="eyebrow mb-2" style={{ color: 'var(--accent)' }}>
          Sign In
        </p>
        <h3
          className="mb-1 leading-none"
          style={{
            fontFamily: 'var(--font-bebas), Bebas Neue, sans-serif',
            fontSize: 36,
            color: '#fff',
          }}
        >
          Save your builds.
        </h3>
        <p className="text-xs mb-5" style={{ color: '#888' }}>
          We&apos;ll remember you on this device so your garage stays in sync.
        </p>

        <label className="block text-[10px] uppercase tracking-[0.18em] mb-1" style={{ color: '#888' }}>
          Name
        </label>
        <input
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="Mike Anderson"
          className="w-full rounded-xl px-4 py-3 mb-3 text-sm outline-none"
          style={{ background: '#0e0e0e', color: '#fff', border: '1px solid #2a2a2a' }}
        />
        <label className="block text-[10px] uppercase tracking-[0.18em] mb-1" style={{ color: '#888' }}>
          Email
        </label>
        <input
          type="email"
          value={email}
          onChange={e => setEmail(e.target.value)}
          placeholder="mike@example.com"
          className="w-full rounded-xl px-4 py-3 mb-5 text-sm outline-none"
          style={{ background: '#0e0e0e', color: '#fff', border: '1px solid #2a2a2a' }}
        />

        <div className="flex gap-2">
          <button
            onClick={onClose}
            className="flex-1 py-3 rounded-xl text-xs font-semibold tracking-[0.18em] uppercase"
            style={{ background: '#252525', color: '#f0f0f0' }}
          >
            Cancel
          </button>
          <button
            onClick={() => onSubmit(name, email)}
            disabled={!valid}
            className="flex-1 py-3 rounded-xl text-xs font-semibold tracking-[0.18em] uppercase disabled:opacity-50"
            style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
          >
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}
