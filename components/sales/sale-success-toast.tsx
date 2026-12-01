'use client';

import { useEffect, useRef } from 'react';
import { gooeyToast } from '@/components/ui/goey-toaster';

export function SaleSuccessToast({ sold }: { sold: boolean }) {
  const fired = useRef(false);

  useEffect(() => {
    if (!sold || fired.current) return;
    fired.current = true;
    gooeyToast.success('Venta registrada', {
      description: 'Stock y caja actualizados.',
      duration: 4200,
      showProgress: false,
      showTimestamp: false,
      preset: 'snappy',
      sound: false,
    });
  }, [sold]);

  return null;
}
