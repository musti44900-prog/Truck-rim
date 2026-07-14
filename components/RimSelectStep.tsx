'use client';

import { useMemo, useState } from 'react';
import { useStore } from '@/lib/store';
import { getRimsForTruck } from '@/lib/data';
import { Rim } from '@/lib/types';

interface Props {
  onBack: () => void;
  onNext: () => void;
}

const FILTERS = ['All', '20"', '22"', 'Matte'] as const;
type Filter = (typeof FILTERS)[number];

export default function RimSelectStep({ onBack, onNext }: Props) {
  const { selectedTruck, selectedRim, setSelectedRim, setWheelPositions } = useStore();
  const [error, setError] = useState<string>();
  const [filter, setFilter] = useState<Filter>('All');

  if (!selectedTruck) {
    return (
      <div className="text-center py-12">
        <p className="text-[color:var(--muted)]">No truck selected.</p>
        <button onClick={onBack} className="btn-secondary mt-4">Back</button>
      </div>
    );
  }

  const compatibleRims = getRimsForTruck(selectedTruck.id);

  // Filter pills: All / 20" / 22" / Matte. Size pills match against rim.size
  // (e.g. "20x12"); "Matte" looks at the name / specs for the finish keyword.
  const filteredRims = useMemo(() => {
    if (filter === 'All') return compatibleRims;
    if (filter === 'Matte') {
      return compatibleRims.filter(r =>
        `${r.name} ${r.specs ?? ''}`.toLowerCase().includes('matte')
      );
    }
    const diameter = filter.replace('"', '');
    return compatibleRims.filter(r => r.size?.startsWith(`${diameter}x`));
  }, [compatibleRims, filter]);

  const handleSelect = (rim: Rim, wheelImage?: string) => {
    // wheelImage lets the user override which angle gets composited onto the
    // truck. We patch imageUrl so downstream (WheelPlacementStep, compositor)
    // doesn't have to know about the gallery at all. We also invalidate any
    // cached rimCrop from a previous selection: crops are pixel coordinates
    // and are meaningless when applied to a different image.
    const nextImage = wheelImage ?? rim.imageUrl;
    if (selectedRim?.imageUrl !== nextImage) {
      setWheelPositions(undefined);
    }
    setSelectedRim(wheelImage ? { ...rim, imageUrl: wheelImage } : rim);
    setError(undefined);
  };

  const handleContinue = () => {
    if (!selectedRim) {
      setError('Please select a rim to preview.');
      return;
    }
    onNext();
  };

  return (
    <div className="max-w-4xl mx-auto">
      <p className="eyebrow mb-2">Step 3 of 4</p>
      <h2 className="text-4xl sm:text-5xl font-black tracking-tight leading-[1.05] mb-3">
        Choose Your Rims
      </h2>
      <p className="text-[color:var(--muted)] text-sm mb-5 max-w-xl">
        All the selected rims are a perfect fit for your{' '}
        <span className="text-[color:var(--foreground)]">
          {selectedTruck.year} {selectedTruck.make} {selectedTruck.model}
        </span>
        .
      </p>

      {/* Filter pills */}
      <div className="flex gap-2 mb-4 overflow-x-auto">
        {FILTERS.map(f => {
          const active = filter === f;
          return (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className="px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 transition-colors"
              style={{
                background: active ? 'var(--accent)' : '#222',
                color: active ? 'var(--accent-ink)' : '#aaa',
              }}
            >
              {f}
            </button>
          );
        })}
      </div>

      {filteredRims.length === 0 ? (
        <div className="card text-center py-12">
          <p className="text-[color:var(--muted)]">
            {compatibleRims.length === 0
              ? 'No rims in our catalog match this truck yet.'
              : `No ${filter} rims in this set — try another filter.`}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {filteredRims.map(rim => (
            <RimCard
              key={rim.id}
              rim={rim}
              active={selectedRim?.id === rim.id}
              activeImage={selectedRim?.id === rim.id ? selectedRim?.imageUrl : undefined}
              onSelect={img => handleSelect(rim, img)}
            />
          ))}
        </div>
      )}

      {error && <p className="mt-4 text-[color:var(--danger)] text-sm">{error}</p>}

      <div className="flex gap-3 mt-6">
        <button
          onClick={onBack}
          className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0"
          style={{ background: '#1e1e1e', color: '#888' }}
          aria-label="Back"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>
        <button
          onClick={handleContinue}
          className="btn-primary flex-1 h-12 flex items-center justify-center gap-2"
          disabled={!selectedRim}
        >
          Next
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </button>
      </div>
    </div>
  );
}

// Vertical product-card matching the Figma Choose-Rims design. The hero rim
// image fills the top of the card at a generous size so spoke counts, finish,
// and lip depth are immediately legible — that's the visual differentiator
// customers actually shop on. Meta (brand, name, size, price) sits beneath.
// The active card gets a lime border + tinted background; when active, a
// secondary thumbnail strip lets the user pick which product photo gets
// composited onto the truck.
function RimCard({
  rim,
  active,
  activeImage,
  onSelect,
}: {
  rim: Rim;
  active: boolean;
  activeImage?: string;
  onSelect: (wheelImage: string) => void;
}) {
  const gallery = [rim.imageUrl, ...(rim.alternateImages ?? [])];
  const [chosenIdx, setChosenIdx] = useState(0);
  const externalIdx = active && activeImage ? gallery.indexOf(activeImage) : -1;
  const effectiveIdx = externalIdx >= 0 ? externalIdx : chosenIdx;
  const displaySrc = gallery[effectiveIdx] ?? rim.imageUrl;
  const pick = (i: number) => {
    setChosenIdx(i);
    onSelect(gallery[i]);
  };
  return (
    <div
      onClick={() => pick(effectiveIdx)}
      className="rounded-2xl overflow-hidden text-left cursor-pointer transition-colors"
      style={{
        background: active ? '#1e2a10' : '#1a1a1a',
        border: `1px solid ${active ? 'rgba(212,245,77,0.45)' : '#252525'}`,
        boxShadow: active ? '0 0 0 3px rgba(212,245,77,0.12)' : 'none',
      }}
    >
      {/* Hero rim photo — large square so spokes / finish are easy to compare. */}
      <div
        className="relative w-full aspect-square flex items-center justify-center"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, #1a1a1a 0%, #0c0c0c 70%)',
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={displaySrc}
          alt={rim.name}
          className="max-w-[88%] max-h-[88%] object-contain drop-shadow-[0_12px_24px_rgba(0,0,0,0.55)]"
        />
        {active && (
          <div
            className="absolute top-3 right-3 w-6 h-6 rounded-full flex items-center justify-center"
            style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
            aria-hidden
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </div>
        )}
        {rim.size && (
          <p
            className="absolute top-3 left-3 text-[10px] uppercase tracking-[0.16em] px-2 py-1 rounded"
            style={{ background: 'rgba(0,0,0,0.55)', color: '#fff' }}
          >
            {rim.size}
          </p>
        )}
      </div>

      {/* Meta row */}
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.14em]" style={{ color: '#888' }}>
              {rim.brand}
            </p>
            <p className="font-semibold text-sm leading-tight truncate">{rim.name}</p>
            {rim.specs && (
              <p className="text-xs mt-1" style={{ color: '#666' }}>
                {rim.specs}
              </p>
            )}
          </div>
          {rim.price && (
            <div className="text-right shrink-0">
              <p className="font-bold text-base leading-none">{rim.price}</p>
              <p className="text-[10px] mt-1" style={{ color: '#888' }}>/ ea</p>
            </div>
          )}
        </div>

        {/* Multi-angle strip — only visible when this card is the active
            selection. Lets the user choose which product photo gets
            composited onto the truck. */}
        {active && gallery.length > 1 && (
          <div className="flex gap-2 mt-3 pt-3" style={{ borderTop: '1px solid #252525' }}>
            {gallery.map((src, i) => (
              <button
                key={src}
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  pick(i);
                }}
                className="aspect-square rounded-md overflow-hidden w-14"
                style={{
                  background: '#0c0c0c',
                  border: `1px solid ${effectiveIdx === i ? 'var(--accent)' : '#252525'}`,
                }}
                aria-label={`Use angle ${i + 1}${effectiveIdx === i ? ' (current)' : ''}`}
                title={effectiveIdx === i ? 'On wheel' : 'Click to use on truck'}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" className="w-full h-full object-contain" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
