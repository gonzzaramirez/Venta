'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { recordCashMovement } from '@/app/actions/cash';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { centsFromInput, formatARS } from '@/lib/format';
import { notify, notifyError } from '@/lib/toast';
import { isRedirectError } from '@/lib/router-errors';
import { cn } from '@/lib/utils';

type MovementType = 'in' | 'out';

const PRESET_REASONS: Record<MovementType, string[]> = {
  out: ['Pago a proveedor', 'Retiro parcial a caja fuerte', 'Gasto del local'],
  in: ['Ingreso de cambio', 'Aporte de efectivo'],
};

export function CashMovementButton({
  label = 'Retiro / Ingreso',
  defaultType = 'out',
  size = 'sm',
  variant = 'outline',
  className,
}: {
  label?: string;
  defaultType?: MovementType;
  size?: 'sm' | 'xs' | 'default' | 'lg';
  variant?: 'outline' | 'ghost' | 'default' | 'secondary';
  className?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<MovementType>(defaultType);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const inFlightRef = useRef(false);

  const amountCents = centsFromInput(amount);

  const resetFields = () => {
    setType(defaultType);
    setAmount('');
    setReason('');
    setError(null);
  };

  const handleOpenChange = (next: boolean) => {
    if (!next && inFlightRef.current) return;
    setOpen(next);
    if (next) {
      setType(defaultType);
      setError(null);
    } else {
      resetFields();
    }
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (inFlightRef.current || pending) return;
    setError(null);

    if (amountCents <= 0) {
      setError('Ingresá un monto mayor a cero.');
      return;
    }
    if (!reason.trim()) {
      setError('Contanos el motivo del retiro o ingreso.');
      return;
    }

    inFlightRef.current = true;
    const formData = new FormData();
    formData.set('type', type);
    formData.set('amount', amount);
    formData.set('reason', reason.trim());

    startTransition(async () => {
      try {
        const result = await recordCashMovement(formData);
        if (!result.ok) {
          setError(result.description ?? result.title);
          notify(result.title, result.description, 'error');
          return;
        }
        notify(result.title, result.description);
        resetFields();
        setOpen(false);
        router.refresh();
      } catch (cause) {
        if (isRedirectError(cause)) return;
        notifyError(cause);
        setError('No se pudo registrar el movimiento. Intentá de nuevo.');
      } finally {
        inFlightRef.current = false;
      }
    });
  };

  return (
    <>
      <Button
        className={className}
        onClick={() => handleOpenChange(true)}
        size={size}
        type="button"
        variant={variant}
      >
        {label}
      </Button>

      <Dialog onOpenChange={handleOpenChange} open={open}>
        <DialogContent className="max-w-md sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Movimiento de efectivo</DialogTitle>
            <DialogDescription>
              Se guarda en la caja abierta y se descuenta o suma del efectivo esperado al momento.
            </DialogDescription>
          </DialogHeader>

          <form className="space-y-4" onSubmit={submit}>
            <div className="grid grid-cols-2 gap-2">
              <button
                className={cn(
                  'flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition-colors',
                  type === 'out'
                    ? 'border-danger bg-danger-soft text-danger'
                    : 'border-line bg-surface text-foreground hover:border-line-strong',
                )}
                onClick={() => setType('out')}
                type="button"
              >
                <span className="flex items-center gap-1.5 text-[13px] font-semibold">
                  <ArrowUpRight className="size-4" />
                  Retiro (sale plata)
                </span>
                <span className="text-[11.5px] text-muted-foreground">Retiro, proveedor, flete</span>
              </button>
              <button
                className={cn(
                  'flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition-colors',
                  type === 'in'
                    ? 'border-forest-ink bg-ok-soft text-forest-ink'
                    : 'border-line bg-surface text-foreground hover:border-line-strong',
                )}
                onClick={() => setType('in')}
                type="button"
              >
                <span className="flex items-center gap-1.5 text-[13px] font-semibold">
                  <ArrowDownLeft className="size-4" />
                  Ingreso (entra plata)
                </span>
                <span className="text-[11.5px] text-muted-foreground">Cambio o aporte de efectivo</span>
              </button>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="movement-amount" className="text-[12.5px]">
                Monto en efectivo
              </Label>
              <MoneyInput
                className="h-11 rounded-xl border-line-strong bg-surface text-[17px] font-semibold"
                id="movement-amount"
                onValueChange={setAmount}
                placeholder="0"
                value={amount}
              />
              {amountCents > 0 ? (
                <p className="text-[11.5px] text-muted-foreground">
                  Se va a {type === 'out' ? 'descontar' : 'sumar'}{' '}
                  <span className="font-semibold text-foreground">{formatARS(amountCents)}</span> del
                  efectivo esperado.
                </p>
              ) : null}
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="movement-reason" className="text-[12.5px]">
                Motivo
              </Label>
              <Input
                className="h-10 rounded-lg border-line bg-surface"
                id="movement-reason"
                maxLength={240}
                onChange={(event) => setReason(event.target.value)}
                placeholder={type === 'out' ? 'Ej. Pago proveedor Bebidas S.A.' : 'Ej. Cambio de billetes chicos'}
                value={reason}
              />
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {PRESET_REASONS[type].map((preset) => (
                  <button
                    className="rounded-full border border-line bg-muted/40 px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-forest-ink hover:text-forest-ink"
                    key={preset}
                    onClick={() => setReason(preset)}
                    type="button"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {error ? (
              <p className="rounded-lg bg-danger-soft px-3 py-2 text-[12.5px] text-danger" role="alert">
                {error}
              </p>
            ) : null}

            <div className="flex justify-end gap-2 pt-1">
              <Button
                disabled={pending}
                onClick={() => handleOpenChange(false)}
                type="button"
                variant="outline"
              >
                Cancelar
              </Button>
              <Button
                disabled={pending || amountCents <= 0 || !reason.trim()}
                type="submit"
              >
                {pending ? 'Guardando…' : type === 'out' ? 'Registrar retiro' : 'Registrar ingreso'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
