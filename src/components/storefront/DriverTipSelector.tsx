import React, { useState } from 'react';
import { HeartHandshake } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';

const TIP_PRESETS = [0, 10, 20, 30, 50];

export function DriverTipSelector({ compact = false }: { compact?: boolean }) {
  const { driverTipRupees, setDriverTipRupees } = useApp();
  const [customOpen, setCustomOpen] = useState(
    driverTipRupees > 0 && !TIP_PRESETS.includes(driverTipRupees),
  );

  return (
    <div
      className={
        compact
          ? 'rounded-xl border border-border bg-bg-page p-3'
          : 'rounded-2xl border border-border bg-bg-surface p-5'
      }
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-ink">
            <HeartHandshake className="h-4 w-4" />
          </span>
          <div>
            <div className="text-xs font-extrabold text-ink">Tip your delivery partner</div>
            <div className="text-[10px] text-text-secondary">
              100% goes to your rider (paid on delivery)
            </div>
          </div>
        </div>
        {driverTipRupees > 0 && (
          <span className="rounded-md bg-success-soft px-2 py-0.5 text-[10px] font-bold text-success tabular-nums">
            +₹{driverTipRupees}
          </span>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {TIP_PRESETS.map((amt) => {
          const active = !customOpen && driverTipRupees === amt;
          return (
            <button
              key={amt}
              type="button"
              onClick={() => {
                setCustomOpen(false);
                setDriverTipRupees(amt);
              }}
              className={`h-8 rounded-lg border px-2.5 text-xs font-bold tabular-nums transition-colors ${
                active
                  ? 'border-ink bg-ink text-brand'
                  : 'border-border bg-bg-surface text-ink hover:border-ink/40'
              }`}
            >
              {amt === 0 ? 'None' : `₹${amt}`}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setCustomOpen((v) => !v)}
          className={`h-8 rounded-lg border px-2.5 text-xs font-bold transition-colors ${
            customOpen
              ? 'border-ink bg-ink text-brand'
              : 'border-border bg-bg-surface text-ink hover:border-ink/40'
          }`}
        >
          Custom
        </button>
      </div>

      {customOpen && (
        <div className="mt-2.5 flex items-center gap-2">
          <span className="text-xs font-bold text-text-secondary">₹</span>
          <input
            type="number"
            min={0}
            max={500}
            value={driverTipRupees || ''}
            onChange={(e) => {
              const v = Math.max(0, Math.min(500, Math.floor(Number(e.target.value) || 0)));
              setDriverTipRupees(v);
            }}
            placeholder="Enter amount (0–500)"
            className="h-9 w-36 rounded-lg border border-border bg-bg-surface px-3 text-xs font-semibold tabular-nums text-ink focus:border-ink focus:outline-none"
          />
        </div>
      )}
    </div>
  );
}
