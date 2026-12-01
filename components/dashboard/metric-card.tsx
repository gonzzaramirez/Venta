'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { RollingNumber } from '@/components/ui/rolling-number';
import { formatARS, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * KPI card for the dashboard. `kind="money"` expects the value in cents and
 * renders it with the shared ARS formatter; `kind="count"` uses plain numbers.
 */
export function MetricCard({
  label,
  value,
  description,
  kind = 'money',
  featured = false,
  className,
}: {
  label: string;
  value: number;
  description?: string;
  kind?: 'money' | 'count';
  featured?: boolean;
  className?: string;
}) {
  const format = kind === 'money' ? formatARS : formatNumber;

  return (
    <Card className={cn('h-full', featured && 'border-primary/35 bg-primary/[0.03]', className)}>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        <p className="font-mono text-3xl font-semibold tracking-tight text-foreground tabular-nums">
          <RollingNumber format={format} precision={0} value={value} />
        </p>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardContent>
    </Card>
  );
}
