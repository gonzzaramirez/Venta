'use client';

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ShortcutsContent } from '@/components/keyboard/shortcuts-content';

export function ShortcutsDialog({
  open,
  onOpenChange,
  includePos = true,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  includePos?: boolean;
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="max-h-[85vh] max-w-lg">
        <DialogHeader>
          <DialogTitle>Atajos de teclado</DialogTitle>
          <DialogDescription>
            Todo lo importante queda a un golpe. En Vender, los números cargan productos.
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-[60vh] pr-3">
          <ShortcutsContent includePos={includePos} />
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
