'use client';

import { Plus, Split, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { formatARS } from '@/lib/format';
import { computeChangeCents, type PaymentMethod } from '@/lib/sales-validation';

export const POS_PAYMENT_METHODS: Array<{ value: PaymentMethod; label: string; key: string }> = [
  { value: 'cash', label: 'Efectivo', key: 'F1' },
  { value: 'debit', label: 'Débito', key: 'F2' },
  { value: 'credit', label: 'Crédito', key: 'F3' },
  { value: 'transfer', label: 'Transferencia', key: 'F4' },
  { value: 'mercadopago', label: 'Mercado Pago', key: 'F5' },
  { value: 'other', label: 'Otro', key: 'F6' },
];

export const OFFLINE_ALLOWED_METHODS: ReadonlySet<PaymentMethod> = new Set([
  'cash',
  'transfer',
  'other',
]);

export type SplitPaymentLine = {
  id: string;
  method: PaymentMethod;
  amount: string;
};

const QUICK_CASH_BILLS = [1000, 2000, 5000, 10000, 20000];

export function parsePesosToCents(raw: string): number {
  const normalized = raw.replace(',', '.').trim();
  if (!normalized) return 0;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100);
}

export function PaymentPanel({
  totalCents,
  isOffline,
  method,
  onMethodChange,
  splitEnabled,
  onToggleSplit,
  splitLines,
  onSplitLinesChange,
  cashReceived,
  onCashReceivedChange,
}: {
  totalCents: number;
  isOffline: boolean;
  method: PaymentMethod;
  onMethodChange: (method: PaymentMethod) => void;
  splitEnabled: boolean;
  onToggleSplit: () => void;
  splitLines: SplitPaymentLine[];
  onSplitLinesChange: (lines: SplitPaymentLine[]) => void;
  cashReceived: string;
  onCashReceivedChange: (value: string) => void;
}) {
  const assignedCents = splitEnabled
    ? splitLines.reduce((sum, line) => sum + parsePesosToCents(line.amount), 0)
    : totalCents;
  const remainingCents = totalCents - assignedCents;

  const cashDueCents = splitEnabled
    ? splitLines
        .filter((line) => line.method === 'cash')
        .reduce((sum, line) => sum + parsePesosToCents(line.amount), 0)
    : method === 'cash'
      ? totalCents
      : 0;

  const cashReceivedCents = parsePesosToCents(cashReceived);
  const { changeCents, missingCents } = computeChangeCents(cashDueCents, cashReceivedCents);

  const updateLine = (id: string, patch: Partial<SplitPaymentLine>) => {
    onSplitLinesChange(
      splitLines.map((line) => (line.id === id ? { ...line, ...patch } : line)),
    );
  };

  const addLine = () => {
    const used = new Set(splitLines.map((l) => l.method));
    const nextMethod =
      POS_PAYMENT_METHODS.find((m) => !used.has(m.value))?.value ?? 'mercadopago';
    const nextAmount = remainingCents > 0 ? (remainingCents / 100).toFixed(2).replace('.', ',') : '';
    onSplitLinesChange([
      ...splitLines,
      { id: `${Date.now()}-${splitLines.length}`, method: nextMethod, amount: nextAmount },
    ]);
  };

  const removeLine = (id: string) => {
    const next = splitLines.filter((line) => line.id !== id);
    if (next.length <= 1) {
      onToggleSplit();
      return;
    }
    onSplitLinesChange(next);
  };

  const fillRemaining = (id: string) => {
    const current = splitLines.find((line) => line.id === id);
    if (!current) return;
    const otherTotal = splitLines
      .filter((line) => line.id !== id)
      .reduce((sum, line) => sum + parsePesosToCents(line.amount), 0);
    const needed = Math.max(0, totalCents - otherTotal);
    updateLine(id, { amount: (needed / 100).toFixed(2).replace('.', ',') });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">Medio de pago</span>
        {!isOffline ? (
          <Button
            onClick={onToggleSplit}
            size="xs"
            type="button"
            variant={splitEnabled ? 'default' : 'outline'}
          >
            <Split className="size-3.5" />
            {splitEnabled ? 'Pago único' : 'Dividir pago'}
            <Kbd className="ml-1">F8</Kbd>
          </Button>
        ) : (
          <span className="text-[11px] text-muted-foreground">Offline: 1 medio</span>
        )}
      </div>

      {!splitEnabled ? (
        <div className="grid grid-cols-2 gap-2">
          {POS_PAYMENT_METHODS.map((option) => {
            const disabled = isOffline && !OFFLINE_ALLOWED_METHODS.has(option.value);
            return (
              <Button
                className="justify-between"
                disabled={disabled}
                key={option.value}
                onClick={() => onMethodChange(option.value)}
                type="button"
                variant={method === option.value ? 'default' : 'outline'}
              >
                <span>{option.label}</span>
                <Kbd>{option.key}</Kbd>
              </Button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2 rounded-[10px] border border-border bg-paper p-3">
          {splitLines.map((line) => (
            <div className="flex items-center gap-2" key={line.id}>
              <select
                aria-label="Medio de pago"
                className="h-9 flex-1 rounded-[10px] border border-input bg-paper px-2.5 text-sm text-foreground"
                onChange={(event) =>
                  updateLine(line.id, { method: event.target.value as PaymentMethod })
                }
                value={line.method}
              >
                {POS_PAYMENT_METHODS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <Input
                aria-label="Monto del medio de pago"
                className="h-9 w-28 text-right font-mono tabular-nums"
                inputMode="decimal"
                onChange={(event) => updateLine(line.id, { amount: event.target.value })}
                placeholder="0,00"
                value={line.amount}
              />
              {remainingCents !== 0 ? (
                <Button
                  onClick={() => fillRemaining(line.id)}
                  size="xs"
                  title="Completar saldo restante"
                  type="button"
                  variant="outline"
                >
                  Saldo
                </Button>
              ) : null}
              <Button
                aria-label="Quitar medio de pago"
                onClick={() => removeLine(line.id)}
                size="icon-xs"
                type="button"
                variant="ghost"
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          ))}

          <div className="flex items-center justify-between pt-1 text-xs">
            <Button onClick={addLine} size="xs" type="button" variant="ghost">
              <Plus className="size-3.5" />
              Otro medio
            </Button>
            <span
              className={`font-mono font-medium tabular-nums ${
                remainingCents === 0 ? 'text-forest-ink' : 'text-destructive'
              }`}
            >
              {remainingCents === 0
                ? 'Total cubierto'
                : remainingCents > 0
                  ? `Faltan ${formatARS(remainingCents)}`
                  : `Sobran ${formatARS(Math.abs(remainingCents))}`}
            </span>
          </div>
        </div>
      )}

      {cashDueCents > 0 ? (
        <div className="space-y-2 rounded-[10px] border border-border bg-paper p-3">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="text-muted-foreground">Paga con (efectivo)</span>
            <Input
              aria-label="Monto recibido en efectivo"
              className="h-9 w-32 text-right font-mono tabular-nums"
              inputMode="decimal"
              onChange={(event) => onCashReceivedChange(event.target.value)}
              placeholder={(cashDueCents / 100).toFixed(2).replace('.', ',')}
              value={cashReceived}
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button
              onClick={() =>
                onCashReceivedChange((cashDueCents / 100).toFixed(2).replace('.', ','))
              }
              size="xs"
              type="button"
              variant="outline"
            >
              Exacto
            </Button>
            {QUICK_CASH_BILLS.map((bill) => (
              <Button
                key={bill}
                onClick={() => onCashReceivedChange(String(bill))}
                size="xs"
                type="button"
                variant="outline"
              >
                ${bill.toLocaleString('es-AR')}
              </Button>
            ))}
          </div>
          {cashReceived.trim() !== '' ? (
            <div className="flex items-center justify-between border-t border-border pt-2 text-sm">
              <span className="font-medium text-muted-foreground">
                {missingCents > 0 ? 'Falta efectivo' : 'Vuelto'}
              </span>
              <span
                className={`font-mono text-lg font-semibold tabular-nums ${
                  missingCents > 0 ? 'text-destructive' : 'text-forest-ink'
                }`}
              >
                {formatARS(missingCents > 0 ? missingCents : changeCents)}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
