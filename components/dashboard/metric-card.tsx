'use client';

import {
  HaloCard,
  HaloCardContent,
  HaloCardDescription,
  HaloCardHeader,
  HaloCardTitle,
} from '@/components/ui/halo-card';
import { RollingNumber } from '@/components/ui/rolling-number';

export function MetricCard({
  label,
  value,
  description,
  kind = 'money',
}: {
  label: string;
  value: number;
  description?: string;
  kind?: 'money' | 'count';
}) {
  return (
    <HaloCard interactive={false}>
      <HaloCardHeader>
        <HaloCardTitle>{label}</HaloCardTitle>
        {description ? <HaloCardDescription>{description}</HaloCardDescription> : null}
      </HaloCardHeader>
      <HaloCardContent>
        <span className="text-3xl font-semibold tracking-tight text-foreground tabular-nums">
          <RollingNumber
            value={value}
            format={(n) => (kind === 'money' ? `$${n.toFixed(2)}` : Math.round(n).toLocaleString('es-AR'))}
          />
        </span>
      </HaloCardContent>
    </HaloCard>
  );
}
