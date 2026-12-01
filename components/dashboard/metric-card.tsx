'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { MagicCard } from '@/components/ui/magic-card';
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

  const body = (
    <>
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <div className="space-y-1">
        <p className="font-mono text-3xl font-semibold tracking-tight text-foreground tabular-nums">
          <RollingNumber format={format} precision={0} value={value} />
        </p>
        {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
      </div>
    </>
  );

  if (featured) {
    return (
      <MagicCard
        className={cn('h-full rounded-xl', className)}
        gradientColor="#10b981"
        gradientFrom="#6ee7b7"
        gradientOpacity={0.12}
        gradientTo="#047857"
      >
        <div className="flex h-full flex-col justify-between gap-3 p-6">{body}</div>
      </MagicCard>
    );
  }

  return (
    <Card className={cn('h-full', className)}>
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
