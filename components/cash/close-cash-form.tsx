'use client';

import { useState } from 'react';
import { closeCashSession } from '@/app/actions/cash';
import { ActionForm } from '@/components/ui/action-form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { centsFromInput, formatARS } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Cierre de caja con diferencia en vivo: el número aparece antes de confirmar. */
export function CloseCashForm({ expectedCents }: { expectedCents: number | null }) {
  const [counted, setCounted] = useState('');
  const [notes, setNotes] = useState('');
  const countedCents = centsFromInput(counted);
  const blindClose = expectedCents === null;
  const difference = blindClose ? null : countedCents - expectedCents;
  const hasValue = counted.trim().length > 0;

  return (
    <ActionForm
      action={closeCashSession}
      className="space-y-3"
      onSuccess={() => {
        setCounted('');
        setNotes('');
      }}
    >
      {expectedCents !== null ? (
        <p className="rounded-lg bg-muted/50 px-3 py-2 text-[12px] text-muted-foreground">
          Efectivo esperado según el sistema:{' '}
          <span className="nums font-semibold text-foreground">{formatARS(expectedCents)}</span>
        </p>
      ) : (
        <p className="rounded-lg bg-muted/50 px-3 py-2 text-[12px] text-muted-foreground">
          Cierre a ciegas: la diferencia la revisa un responsable del comercio.
        </p>
      )}

      <div className="grid gap-2">
        <Label className="text-[12px] font-medium text-muted-foreground" htmlFor="closingAmount">
          Monto contado
        </Label>
        <MoneyInput
          className="h-11 rounded-xl border-line-strong bg-surface text-[16px]"
          id="closingAmount"
          name="closingAmount"
          onValueChange={setCounted}
          placeholder="0"
          value={counted}
        />
      </div>

      {difference !== null ? (
        <div
          className={cn(
            'flex items-center justify-between rounded-xl px-3 py-2.5 text-[13px]',
            !hasValue && 'bg-muted/60',
            hasValue && difference === 0 && 'bg-ok-soft',
            hasValue && difference < 0 && 'bg-danger-soft',
            hasValue && difference > 0 && 'bg-warn-soft',
          )}
        >
          <span className="text-muted-foreground">Diferencia</span>
          <span
            className={cn(
              'nums font-semibold',
              !hasValue && 'text-muted-foreground',
              hasValue && difference === 0 && 'text-forest-ink',
              hasValue && difference < 0 && 'text-danger',
              hasValue && difference > 0 && 'text-warn',
            )}
          >
            {!hasValue
              ? '—'
              : difference === 0
                ? 'Caja cuadrada'
                : `${difference > 0 ? 'Sobran' : 'Faltan'} ${formatARS(Math.abs(difference))}`}
          </span>
        </div>
      ) : null}

      <div className="grid gap-2">
        <Label className="text-[12px] font-medium text-muted-foreground" htmlFor="notes">
          Notas del cierre
        </Label>
        <Input
          className="h-9 rounded-lg border-line"
          id="notes"
          name="notes"
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Opcional: retiro, faltante, observaciones"
          value={notes}
        />
      </div>

      <Button className="w-full" disabled={!hasValue} size="lg" type="submit">
        Cerrar caja
      </Button>
      <p className="text-[11.5px] leading-relaxed text-muted-foreground">
        Se guarda el cierre con {hasValue ? formatARS(countedCents) : 'el monto contado'} y queda en el
        historial. {blindClose ? 'La diferencia se revisa del lado de supervisión.' : ''}
      </p>
    </ActionForm>
  );
}
