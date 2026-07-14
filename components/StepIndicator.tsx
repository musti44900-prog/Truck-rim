'use client';

import { Step } from '@/app/page';

interface Props {
  steps: { id: Step; label: string }[];
  current: Step;
}

// Progress strip per Figma export: filled lime bars for reached steps, hairline
// for pending. Active label is lime, completed labels foreground, pending muted.
export default function StepIndicator({ steps, current }: Props) {
  const currentIdx = steps.findIndex(s => s.id === current);
  return (
    <div>
      <div className="flex items-center gap-2">
        {steps.map((s, i) => {
          const reached = i <= currentIdx;
          return (
            <div
              key={s.id}
              className="flex-1 h-[3px] rounded-full transition-colors"
              style={{ background: reached ? 'var(--accent)' : 'var(--border)' }}
            />
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-between">
        {steps.map((s, i) => {
          const active = i === currentIdx;
          const done = i < currentIdx;
          return (
            <span
              key={s.id}
              className="flex-1 text-[10px] font-semibold uppercase tracking-[0.18em]"
              style={{
                color: active
                  ? 'var(--accent)'
                  : done
                  ? 'var(--foreground)'
                  : 'var(--muted-2)',
              }}
            >
              {s.label}
            </span>
          );
        })}
      </div>
    </div>
  );
}
