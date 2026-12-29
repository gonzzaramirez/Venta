'use client';

import { useState, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { ActionForm } from '@/components/ui/action-form';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { ActionResult } from '@/lib/action-result';

export function CreateDialog({
  action,
  triggerLabel,
  title,
  description,
  submitLabel = 'Guardar',
  children,
}: {
  action: (formData: FormData) => Promise<ActionResult | void>;
  triggerLabel: string;
  title: string;
  description: string;
  submitLabel?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog onOpenChange={setOpen} open={open}>
      <Button onClick={() => setOpen(true)}>
        <Plus />
        {triggerLabel}
      </Button>
      <DialogContent className="p-5 sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-2xl font-black tracking-[-0.03em]">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <ActionForm
          action={action}
          className="flex flex-col gap-4"
          onSuccess={() => setOpen(false)}
        >
          {children}
          <Button className="mt-2 w-full" size="lg" type="submit">
            {submitLabel}
          </Button>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
