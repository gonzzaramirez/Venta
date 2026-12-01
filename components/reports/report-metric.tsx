'use client';

import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { RollingNumber } from '@/components/ui/rolling-number';
import { formatARS, formatNumber } from '@/lib/format';

export function ReportMetric({
  label,
  value,
  kind = 'money',
}: {
  label: string;
  value: number;
  kind?: 'money' | 'count';
}) {
  const format = kind === 'money' ? formatARS : formatNumber;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="font-mono text-2xl tabular-nums">
          <RollingNumber value={value} precision={0} format={format} />
        </CardTitle>
      </CardHeader>
    </Card>
  );
}
