'use client';

import * as React from 'react';
import { Input } from '@/components/ui/input';
import { normalizeMoneyString } from '@/lib/format';
import {
  cleanMoneyValue,
  computeMoneyEdit,
  deleteMoneyChar,
  formatRawMoney,
  rawMoneyFromProp,
  replaceMoneyRange,
} from '@/lib/money-mask';
import { cn } from '@/lib/utils';

type MoneyInputProps = Omit<
  React.ComponentProps<typeof Input>,
  'value' | 'defaultValue' | 'onChange' | 'inputMode'
> & {
  /** Valor crudo numérico (`"1234.56"` o `"1234,56"`), nunca formateado con puntos de miles. */
  value?: string;
  defaultValue?: string;
  /** Devuelve siempre el valor limpio (sin puntos de miles, decimal con `.`). */
  onValueChange?: (value: string) => void;
};

/**
 * Input de moneda con separadores de miles visuales (`1.234.567,89`).
 * El dato que se guarda o viaja en FormData es limpio (`1234567.89`).
 */
export function MoneyInput({
  value,
  defaultValue,
  onValueChange,
  name,
  className,
  onKeyDown: onKeyDownProp,
  ...props
}: MoneyInputProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [raw, setRaw] = React.useState(() => rawMoneyFromProp(value ?? defaultValue));
  const [lastPropValue, setLastPropValue] = React.useState(value);

  // Sincroniza cambios externos de `value` (botones rápidos, reset, etc.) sin pisar la coma en edición.
  if (value !== lastPropValue) {
    setLastPropValue(value);
    if (value !== undefined) {
      const nextRaw = rawMoneyFromProp(value);
      if (nextRaw !== raw && nextRaw !== cleanMoneyValue(raw)) {
        setRaw(nextRaw);
      }
    }
  }

  // Soporta `form.reset()` cuando el input se usa dentro de ActionForm con resetOnSuccess.
  React.useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const handleReset = () => {
      const initialRaw = rawMoneyFromProp(defaultValue);
      setRaw(initialRaw);
      onValueChange?.(cleanMoneyValue(initialRaw));
    };
    form.addEventListener('reset', handleReset);
    return () => form.removeEventListener('reset', handleReset);
  }, [defaultValue, onValueChange]);

  const scheduleCursor = (pos: number) => {
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el && document.activeElement === el) {
        el.setSelectionRange(pos, pos);
      }
    });
  };

  const commit = (nextRaw: string, cursor: number) => {
    setRaw(nextRaw);
    onValueChange?.(cleanMoneyValue(nextRaw));
    scheduleCursor(cursor);
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const nextDisplay = event.target.value;
    const cursor = event.target.selectionStart ?? nextDisplay.length;
    const next = computeMoneyEdit(raw, nextDisplay, cursor);
    commit(next.raw, next.cursor);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    onKeyDownProp?.(event);
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;

    const el = event.currentTarget;
    const pos = el.selectionStart ?? 0;
    const collapsed = pos === (el.selectionEnd ?? pos);
    const display = formatRawMoney(raw);

    if (collapsed && event.key === 'Backspace' && pos > 0) {
      event.preventDefault();
      const next = deleteMoneyChar(raw, pos, 'backward');
      commit(next.raw, next.cursor);
      return;
    }

    if (collapsed && event.key === 'Delete' && pos < display.length) {
      event.preventDefault();
      const next = deleteMoneyChar(raw, pos, 'forward');
      commit(next.raw, next.cursor);
      return;
    }

    // Flechas saltean los puntos de miles para que no se sientan parte del número.
    if (collapsed && event.key === 'ArrowRight' && display[pos] === '.') {
      event.preventDefault();
      el.setSelectionRange(pos + 1, pos + 1);
      return;
    }

    if (collapsed && event.key === 'ArrowLeft' && pos > 0 && display[pos - 1] === '.') {
      event.preventDefault();
      el.setSelectionRange(pos - 1, pos - 1);
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const pasted = normalizeMoneyString(event.clipboardData.getData('text'));
    if (!pasted) return;
    const start = event.currentTarget.selectionStart ?? formatRawMoney(raw).length;
    const end = event.currentTarget.selectionEnd ?? start;
    const next = replaceMoneyRange(raw, start, end, pasted, true);
    commit(next.raw, next.cursor);
  };

  return (
    <>
      {name ? <input name={name} type="hidden" value={cleanMoneyValue(raw)} /> : null}
      <Input
        {...props}
        ref={inputRef}
        autoComplete={props.autoComplete ?? 'off'}
        className={cn('nums', className)}
        inputMode="decimal"
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        value={formatRawMoney(raw)}
      />
    </>
  );
}
