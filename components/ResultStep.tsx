'use client';

import { useState } from 'react';
import { useStore } from '@/lib/store';
import { saveGarageEntry } from '@/lib/garage';

interface Props {
  onBack: () => void;
  onRestart: () => void;
  onChangeRim?: () => void;
  onSaved?: () => void;
}

export default function ResultStep({ onBack, onRestart, onChangeRim, onSaved }: Props) {
  // CHANGE RIM navigates back to the rim catalog. If the parent didn't wire
  // onChangeRim we fall through to onBack so the link is never dead, but the
  // expected wiring routes to step 3 (rim select).
  const changeRim = onChangeRim ?? onBack;
  const { previewImage, selectedRim, selectedTruck } = useStore();
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    if (!previewImage || !selectedRim || !selectedTruck) return;
    // Flip the UI immediately so the user gets feedback even if the network
    // POST to /api/garage takes a beat. saveGarageEntry handles the
    // fallback to localStorage if the backend is unreachable.
    setSaved(true);
    onSaved?.();
    await saveGarageEntry({
      truck: {
        year: selectedTruck.year,
        make: selectedTruck.make,
        model: selectedTruck.model,
        trim: selectedTruck.trim,
      },
      rim: {
        brand: selectedRim.brand,
        name: selectedRim.name,
        imageUrl: selectedRim.imageUrl,
        amazonUrl: selectedRim.amazonUrl,
      },
      previewImage,
    });
  };

  if (!previewImage || !selectedRim) {
    return (
      <div className="text-center py-12">
        <p className="text-[color:var(--muted)]">No preview generated yet.</p>
        <button onClick={onBack} className="btn-secondary mt-4">Back</button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto">
      {/* Hero — truck preview on a dark letterbox. object-contain so the image
          never squeezes; no overlay gradient so the truck stays fully visible
          edge-to-edge. maxHeight 85vh lets the photo fill most of the screen
          while still leaving room for the rim caption + CTAs below. */}
      <div className="relative overflow-hidden rounded-2xl bg-black">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={previewImage}
          alt="AI preview"
          className="block w-full h-auto"
          style={{ maxHeight: '85vh', objectFit: 'contain' }}
        />

        <div className="absolute top-3 left-4">
          <span
            className="text-xs px-2 py-1 rounded font-semibold"
            style={{ background: '#d4f54d22', color: 'var(--accent)', border: '1px solid #d4f54d44' }}
          >
            AI Previewed
          </span>
        </div>

        <div className="absolute top-4 right-4 flex flex-col gap-2">
          <button
            onClick={() => setLiked(!liked)}
            className="w-8 h-8 rounded-full flex items-center justify-center"
            style={{ background: '#ffffff20' }}
            aria-label={liked ? 'Unlike' : 'Like'}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill={liked ? '#ff4455' : 'none'} stroke={liked ? '#ff4455' : '#fff'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.29 1.51 4.04 3 5.5l7 7Z" />
            </svg>
          </button>
          <a
            href={previewImage}
            download={`truck-preview-${selectedRim.id}.jpg`}
            className="w-8 h-8 rounded-full flex items-center justify-center"
            style={{ background: '#ffffff20' }}
            aria-label="Download"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
          </a>
        </div>

      </div>

      {/* Persistent "doesn't look right?" escape hatch. The AI sometimes
          produces a render that doesn't match the customer's expectations
          (wrong perspective, isolated rim slips through despite the prompt
          guards, etc.). Surfacing a one-tap path back to the rim catalog
          right under the hero keeps the funnel from dead-ending. */}
      <button
        onClick={changeRim}
        className="w-full text-left text-xs pt-3 pb-1 flex items-center justify-between"
        style={{ color: '#888' }}
      >
        <span>Result doesn&apos;t look right?</span>
        <span style={{ color: 'var(--accent)' }}>Try another rim →</span>
      </button>

      {/* Rim caption — moved out from over the truck so the AI preview stays
          fully visible. Lives directly under the hero with the rim's image
          thumbnail on the left, brand/name/size on the right. */}
      <div className="flex items-center gap-3 pt-3 pb-3">
        <div
          className="rounded-lg overflow-hidden shrink-0 flex items-center justify-center"
          style={{ width: 56, height: 56, background: '#0c0c0c' }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={selectedRim.imageUrl}
            alt={selectedRim.name}
            className="w-full h-full object-contain"
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] uppercase tracking-[0.12em]" style={{ color: '#888' }}>
            {selectedRim.brand}
          </p>
          <p className="font-bold text-base leading-tight truncate">{selectedRim.name}</p>
          <p className="text-xs" style={{ color: '#666' }}>
            {[selectedRim.size, selectedRim.specs].filter(Boolean).join(' · ')}
          </p>
        </div>
      </div>

      {/* Trust badges */}
      <div className="flex gap-2 pb-2">
        <Badge label="Perfect Fit" />
        <Badge label="AI Previewed" />
        <Badge label="Truck Approved" accent />
      </div>

      {/* Stars + social proof */}
      <div className="flex items-center gap-1 pb-3">
        {[0, 1, 2, 3, 4].map(i => (
          <svg
            key={i}
            width="11"
            height="11"
            viewBox="0 0 24 24"
            fill={i < 4 ? '#d4f54d' : 'none'}
            stroke={i < 4 ? '#d4f54d' : '#555'}
            strokeWidth="2"
          >
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
          </svg>
        ))}
        <span className="text-xs ml-1" style={{ color: '#888' }}>(129)</span>
        <span className="text-xs ml-2" style={{ color: 'var(--accent)' }}>Popular choice</span>
      </div>

      {/* Shop section — Amazon-only. Per product decision we dropped the
          eBay / 1010Tires / TireRack / RealTruck comparison rows; the only
          retailer we actually drive affiliate traffic to is Amazon, so the
          page now collapses to a single hero CTA + price line. */}
      <div className="flex items-center justify-between mb-3 pt-1">
        <p className="text-xs font-semibold tracking-wider" style={{ color: '#aaa' }}>
          SHOP THIS RIM
        </p>
        <button onClick={changeRim} className="text-xs" style={{ color: 'var(--accent)' }}>
          CHANGE RIM
        </button>
      </div>

      <a
        href={selectedRim.amazonUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="w-full flex items-center justify-center gap-3 py-5 rounded-2xl text-sm font-bold tracking-wider uppercase"
        style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9" cy="21" r="1" />
          <circle cx="20" cy="21" r="1" />
          <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
        </svg>
        <span>Shop on Amazon</span>
      </a>
      {selectedRim.price && (
        <p className="text-center text-xs pt-2" style={{ color: '#888' }}>
          {selectedRim.price} · Free Shipping
        </p>
      )}

      {/* Save action — secondary to the Amazon CTA above. */}
      <button
        onClick={handleSave}
        disabled={saved}
        className="w-full mt-3 py-3 rounded-xl text-xs font-semibold tracking-wider uppercase disabled:opacity-60"
        style={{ background: '#252525', color: '#f0f0f0' }}
      >
        {saved ? 'Saved ✓' : 'Save to Garage'}
      </button>

      <button
        onClick={onRestart}
        className="w-full text-xs py-2"
        style={{ color: '#666' }}
      >
        Start over with a different truck
      </button>

      <p className="text-[10px] text-center mt-2" style={{ color: '#444' }}>
        As an Amazon Associate we earn from qualifying purchases. {selectedTruck ? `Fitment shown for ${selectedTruck.year} ${selectedTruck.make} ${selectedTruck.model}.` : ''}
      </p>
    </div>
  );
}

function Badge({ label, accent }: { label: string; accent?: boolean }) {
  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wider"
      style={
        accent
          ? { background: '#d4f54d22', color: 'var(--accent)', border: '1px solid #d4f54d44' }
          : { background: '#1a1a1a', color: '#aaa', border: '1px solid #252525' }
      }
    >
      <span
        className="w-1.5 h-1.5 rounded-full"
        style={{ background: accent ? 'var(--accent)' : '#888' }}
      />
      {label}
    </span>
  );
}
