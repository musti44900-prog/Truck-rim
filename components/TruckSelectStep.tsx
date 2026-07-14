'use client';

import { useMemo, useState } from 'react';
import { useStore } from '@/lib/store';
import { trucks } from '@/lib/data';

interface Props {
  onBack: () => void;
  onNext: () => void;
}

// Year, Make, Model. Year is independent (catalog rows store the start of a
// generation, e.g. "2019+" — so we let the user pick any model-year from 2015
// through the current calendar year). Trim was removed; it didn't affect rim
// compatibility in our catalog and the extra dependency was blocking users
// from moving forward.
const YEAR_FLOOR = 2015;
const YEAR_RANGE = (() => {
  const top = new Date().getFullYear();
  const out: number[] = [];
  for (let y = top; y >= YEAR_FLOOR; y--) out.push(y);
  return out;
})();

export default function TruckSelectStep({ onBack, onNext }: Props) {
  const { selectedTruck, setSelectedTruck } = useStore();
  const [year, setYear] = useState<number | ''>(selectedTruck?.year ?? '');
  const [make, setMake] = useState(selectedTruck?.make ?? '');
  const [model, setModel] = useState(selectedTruck?.model ?? '');
  const [error, setError] = useState<string>();

  const makes = useMemo(() => Array.from(new Set(trucks.map(t => t.make))), []);
  const models = useMemo(
    () => Array.from(new Set(trucks.filter(t => t.make === make).map(t => t.model))),
    [make]
  );

  const handleContinue = () => {
    if (!year || !make || !model) {
      setError('Please choose a year, make, and model.');
      return;
    }
    // Catalog rows are keyed on make+model (the year column is the generation
    // floor); we honor the user's exact year for display & garage entries.
    const match = trucks.find(t => t.make === make && t.model === model);
    if (!match) {
      setError('That make/model combination is not in our catalog yet.');
      return;
    }
    setSelectedTruck({ ...match, year: Number(year), trim: undefined });
    onNext();
  };

  const fullName =
    [year, make, model].filter(Boolean).join(' ') || 'Your truck';

  return (
    <div className="max-w-2xl mx-auto">
      <p className="eyebrow mb-2">Step 2 of 4</p>
      <h2 className="text-4xl sm:text-5xl font-black tracking-tight leading-[1.05] mb-3">
        Select Your Truck
      </h2>
      <p className="text-[color:var(--muted)] text-sm mb-8 max-w-xl">
        Pick your year, make, and model.
      </p>

      <div className="flex flex-col gap-3">
        <SelectCard
          label="Year"
          value={year ? String(year) : ''}
          onChange={v => setYear(v ? Number(v) : '')}
          options={YEAR_RANGE.map(String)}
        />
        <SelectCard
          label="Make"
          value={make}
          onChange={v => {
            setMake(v);
            setModel('');
          }}
          options={makes}
        />
        <SelectCard
          label="Model"
          value={model}
          onChange={setModel}
          options={models}
          disabled={!make}
        />

        {/* Live confirmation card — mirrors the Figma "summary" row. */}
        <div
          className="rounded-xl p-4 mt-1"
          style={{ background: '#1e1e1e', border: '1px solid #2a2a2a' }}
        >
          <p className="font-semibold text-base">{fullName}</p>
          <p className="text-xs text-[color:var(--muted-2)] mt-0.5">
            {year && make && model ? 'Ready to continue' : 'Complete all fields'}
          </p>
        </div>
      </div>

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
          disabled={!year || !make || !model}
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

// Each select sits inside its own dark card with a small label above and a
// chevron-down on the right — directly matches the Figma "Year/Make/Model"
// rows in SelectTruckScreen.
function SelectCard({
  label,
  value,
  onChange,
  options,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  disabled?: boolean;
}) {
  return (
    <div
      className="rounded-xl p-4 transition-colors"
      style={{
        background: '#1a1a1a',
        border: '1px solid #252525',
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <p className="text-[11px] mb-1 uppercase tracking-[0.12em]" style={{ color: '#888' }}>
        {label}
      </p>
      <div className="relative">
        <select
          value={value}
          onChange={e => onChange(e.target.value)}
          disabled={disabled}
          className="w-full appearance-none font-medium text-sm pr-6 bg-transparent outline-none cursor-pointer"
          style={{ color: 'var(--foreground)' }}
        >
          <option value="">Select {label.toLowerCase()}…</option>
          {options.map(o => (
            <option key={o} value={o} style={{ background: '#1a1a1a' }}>
              {o}
            </option>
          ))}
        </select>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#666"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="absolute right-0 top-1 pointer-events-none"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </div>
    </div>
  );
}
