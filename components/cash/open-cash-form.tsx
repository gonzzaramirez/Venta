'use client';

import { useState } from 'react';
import { openCashSession } from '@/app/actions/cash';
import { ActionForm } from '@/components/ui/action-form';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';

export function OpenCashForm() {
  const [amount, setAmount] = useState('');

  return (
    <ActionForm
      action={openCashSession}
      className="space-y-3"
      onSuccess={() => setAmount('')}
    >
      <div className="grid gap-2">
        <Label className="text-[12px] font-medium text-muted-foreground" htmlFor="openingAmount">
          Efectivo inicial
        </Label>
        <MoneyInput
          className="h-11 rounded-xl border-line-strong bg-surface text-[16px]"
          id="openingAmount"
          name="openingAmount"
          onValueChange={setAmount}
          placeholder="0"
          value={amount}
        />
      </div>
      <Button className="w-full" size="lg" type="submit">
        Abrir caja
      </Button>
    </ActionForm>
  );
}
