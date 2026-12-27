'use client';

import { useRef, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ImageDown, Loader2 } from 'lucide-react';
import { enrichCatalogImagesAction } from '@/app/actions/stock';
import { Button } from '@/components/ui/button';
import { gooeyToast } from '@/components/ui/goey-toaster';

export function EnrichImagesButton({ missingCount }: { missingCount: number }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const inFlightRef = useRef(false);

  if (missingCount <= 0) return null;

  const handleClick = () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    startTransition(async () => {
      try {
        const res = await enrichCatalogImagesAction();
        if (!res.ok) {
          gooeyToast.error(res.error, {
            duration: 3500,
            showProgress: false,
            showTimestamp: false,
            preset: 'snappy',
            sound: false,
          });
          return;
        }

        if (res.updated > 0) {
          gooeyToast.success(
            res.updated === 1
              ? 'Se completó 1 foto automáticamente'
              : `Se completaron ${res.updated} fotos automáticamente`,
            {
              description:
                res.remaining > 0
                  ? `Quedan ${res.remaining} productos más por revisar. Podés volver a tocar el botón.`
                  : `Revisados ${res.checked} productos con código de barras.`,
              duration: 4500,
              showProgress: false,
              showTimestamp: false,
              preset: 'snappy',
              sound: false,
            },
          );
          router.refresh();
        } else {
          gooeyToast.info('No se encontraron fotos nuevas en la base pública', {
            description: 'Podés subir o pegar una foto propia desde Editar producto.',
            duration: 4000,
            showProgress: false,
            showTimestamp: false,
            preset: 'snappy',
            sound: false,
          });
        }
      } finally {
        inFlightRef.current = false;
      }
    });
  };

  return (
    <Button disabled={isPending} onClick={handleClick} type="button" variant="outline">
      {isPending ? <Loader2 className="animate-spin" /> : <ImageDown />}
      {isPending ? 'Buscando fotos...' : `Completar fotos (${missingCount})`}
    </Button>
  );
}
