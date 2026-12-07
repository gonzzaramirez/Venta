'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Calendar } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DATE_RANGE_LABELS, type DateRangePreset } from '@/lib/date-range';

const PRESETS: DateRangePreset[] = ['today', 'yesterday', '7d', '30d', 'month', 'prev_month', 'all'];

export function DateRangeFilter({
  preset,
  fromInput,
  toInput,
}: {
  preset: DateRangePreset;
  fromInput: string;
  toInput: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [from, setFrom] = useState(fromInput);
  const [to, setTo] = useState(toInput);

  const selectPreset = (next: DateRangePreset) => {
    const params = new URLSearchParams();
    params.set('range', next);
    router.push(`${pathname}?${params.toString()}`);
  };

  const applyCustom = (event: React.FormEvent) => {
    event.preventDefault();
    const params = new URLSearchParams();
    params.set('range', 'custom');
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    router.push(`${pathname}?${params.toString()}`);
  };

  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {PRESETS.map((id) => (
          <Button
            key={id}
            onClick={() => selectPreset(id)}
            size="xs"
            type="button"
            variant={preset === id ? 'default' : 'outline'}
          >
            {DATE_RANGE_LABELS[id]}
          </Button>
        ))}
      </div>

      <form className="flex flex-wrap items-center gap-2" onSubmit={applyCustom}>
        <Calendar className="hidden size-4 text-muted-foreground sm:block" />
        <Input
          aria-label="Desde"
          className="h-8 w-36 bg-paper text-xs"
          onChange={(e) => setFrom(e.target.value)}
          type="date"
          value={from}
        />
        <span className="text-xs text-muted-foreground">→</span>
        <Input
          aria-label="Hasta"
          className="h-8 w-36 bg-paper text-xs"
          onChange={(e) => setTo(e.target.value)}
          type="date"
          value={to}
        />
        <Button size="xs" type="submit" variant="outline">
          Aplicar
        </Button>
      </form>
    </div>
  );
}
