import React, { useEffect, useState } from 'react';
import { Check, ClipboardCheck, RotateCcw } from 'lucide-react';
import type { ResultChecklistItem } from '../services/lockRecipes';

interface ResultChecklistProps {
  items: readonly ResultChecklistItem[];
  title?: string;
}

export const ResultChecklist: React.FC<ResultChecklistProps> = ({
  items,
  title = 'After generating, check:',
}) => {
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());

  // Reset stale ticks if the checklist item IDs completely change
  const itemKey = items.map((i) => i.id).join('|');
  useEffect(() => {
    setCheckedIds((prev) => {
      const valid = new Set(items.map((i) => i.id));
      const next = new Set<string>();
      prev.forEach((id) => {
        if (valid.has(id)) next.add(id);
      });
      return next;
    });
  }, [itemKey]);

  if (items.length === 0) return null;

  const toggle = (id: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const checkedCount = checkedIds.size;

  return (
    <div className="rounded-xl bg-[#090d16] border border-white/[0.09] p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ClipboardCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="text-xs font-bold text-white truncate">{title}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
            {checkedCount}/{items.length}
          </span>
          {checkedCount > 0 && (
            <button
              type="button"
              onClick={() => setCheckedIds(new Set())}
              aria-label="Reset checklist"
              title="Reset ticks"
              className="min-h-[28px] px-2 rounded-md text-[11px] text-zinc-400 hover:text-white hover:bg-white/[0.06] flex items-center gap-1 cursor-pointer transition"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        {items.map((item) => {
          const isChecked = checkedIds.has(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => toggle(item.id)}
              aria-pressed={isChecked}
              className={`w-full min-h-[36px] px-2.5 py-2 rounded-lg border text-left flex items-start gap-2.5 transition cursor-pointer ${
                isChecked
                  ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-100'
                  : 'bg-[#0e1320] border-white/[0.06] text-zinc-200 hover:border-white/20'
              }`}
            >
              <span
                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 mt-0.5 transition ${
                  isChecked
                    ? 'bg-emerald-400 border-emerald-400 text-slate-950'
                    : 'border-zinc-500 bg-[#080c15]'
                }`}
              >
                {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
              </span>
              <span
                className={`text-xs leading-snug ${
                  isChecked ? 'line-through text-zinc-400' : 'text-zinc-200'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
