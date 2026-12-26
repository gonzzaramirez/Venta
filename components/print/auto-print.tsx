'use client';

import { useEffect } from 'react';

/** Dispara el diálogo de impresión una vez que el ticket ya se renderizó (?autoPrint=1). */
export function AutoPrint({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (!enabled) return;
    const timer = setTimeout(() => {
      window.print();
    }, 400);
    return () => clearTimeout(timer);
  }, [enabled]);
  return null;
}
