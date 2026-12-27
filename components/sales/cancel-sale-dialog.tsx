'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Ban } from 'lucide-react';
import { cancelSaleAction } from '@/app/actions/sales';
import { Button, buttonVariants } from '@/components/ui/button';
import type { VariantProps } from 'class-variance-authority';
import { isRedirectError } from '@/lib/router-errors';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { gooeyToast } from '@/components/ui/goey-toaster';
import { Textarea } from '@/components/ui/textarea';
import { formatARS } from '@/lib/format';

export function CancelSaleButton({
  saleId,
  saleNumber,
  totalCents,
  size = 'sm',
  variant = 'destructive',
  className,
}: {
  saleId: string;
  saleNumber: number;
  totalCents: number;
  size?: NonNullable<VariantProps<typeof buttonVariants>['size']>;
  variant?: NonNullable<VariantProps<typeof buttonVariants>['variant']>;
  className?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const inFlightRef = useRef(false);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setError(null);
    const formData = new FormData(event.currentTarget);

    startTransition(async () => {
      try {
        const result = await cancelSaleAction(formData);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setOpen(false);
        setReason('');
        gooeyToast.success(`Venta #${result.saleNumber} anulada`, {
          description: 'El stock de los productos fue reintegrado.',
          duration: 4200,
          showProgress: false,
          showTimestamp: false,
          preset: 'snappy',
          sound: false,
        });
        router.refresh();
      } catch (cause) {
        if (isRedirectError(cause)) return;
        setError('No se pudo anular la venta. Revisá tu sesión e intentá de nuevo.');
      } finally {
        inFlightRef.current = false;
      }
    });
  };

  return (
    <>
      <Button className={className} onClick={() => setOpen(true)} size={size} type="button" variant={variant}>
        <Ban className="size-3.5" />
        Anular venta
      </Button>

      <Dialog
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setError(null);
        }}
        open={open}
      >
        <DialogContent className="max-w-md sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-2xl font-black tracking-[-0.03em]">
              Anular venta #{saleNumber}
            </DialogTitle>
            <DialogDescription>
              Total {formatARS(totalCents)}. La venta quedará marcada como anulada y se devolverá el
              stock al catálogo automáticamente.
            </DialogDescription>
          </DialogHeader>

          <form className="space-y-4" onSubmit={handleSubmit}>
            <input name="saleId" type="hidden" value={saleId} />
            <Field>
              <FieldLabel htmlFor={`cancel-reason-${saleId}`}>Motivo de la anulación</FieldLabel>
              <Textarea
                id={`cancel-reason-${saleId}`}
                maxLength={240}
                name="reason"
                onChange={(event) => setReason(event.target.value)}
                placeholder="Ej. Error de cobro, devolución del cliente..."
                required
                rows={3}
                value={reason}
              />
            </Field>

            {error ? (
              <div
                className="flex items-start gap-2 rounded-[10px] border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                role="alert"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>{error}</span>
              </div>
            ) : null}

            <div className="flex justify-end gap-2">
              <Button onClick={() => setOpen(false)} type="button" variant="outline">
                Cancelar
              </Button>
              <Button disabled={isPending || !reason.trim()} type="submit" variant="destructive">
                {isPending ? 'Anulando...' : 'Confirmar anulación'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
