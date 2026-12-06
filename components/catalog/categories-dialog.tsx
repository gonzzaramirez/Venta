'use client';

import { useState } from 'react';
import { Archive, Check, Pencil, Plus, Tags, X } from 'lucide-react';
import {
  createCategory,
  deactivateCategory,
  renameCategory,
} from '@/app/actions/catalog-admin';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

export type CategorySummary = {
  id: string;
  name: string;
  active: boolean;
  productCount: number;
};

export function CategoriesDialog({ categories }: { categories: CategorySummary[] }) {
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const activeCount = categories.filter((category) => category.active).length;

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setEditingId(null);
      setConfirmId(null);
    }
  }

  return (
    <Dialog onOpenChange={handleOpenChange} open={open}>
      <Button onClick={() => setOpen(true)} variant="outline">
        <Tags />
        Categorías
      </Button>
      <DialogContent className="max-w-xl p-5 sm:max-w-xl sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-2xl font-black tracking-[-0.03em]">Categorías</DialogTitle>
          <DialogDescription>
            Agrupá el catálogo para filtrar productos y encontrarlos más rápido.
          </DialogDescription>
        </DialogHeader>

        <form
          action={async (formData) => {
            await createCategory(formData);
          }}
          className="flex gap-2"
        >
          <Input
            aria-label="Nueva categoría"
            maxLength={80}
            name="name"
            placeholder="Nueva categoría (ej. Bebidas)"
            required
          />
          <Button type="submit">
            <Plus />
            Agregar
          </Button>
        </form>

        <div className="flex items-center justify-between text-xs font-medium text-slate">
          <span>
            {activeCount} {activeCount === 1 ? 'categoría activa' : 'categorías activas'}
          </span>
          <span>{categories.length} en total</span>
        </div>

        <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
          {categories.length === 0 ? (
            <p className="rounded-[10px] border border-dashed border-border px-4 py-8 text-center text-sm text-slate">
              Todavía no creaste categorías.
            </p>
          ) : (
            categories.map((category) => (
              <div
                key={category.id}
                className="flex items-center gap-2 rounded-[10px] border border-border bg-paper px-3 py-2"
              >
                {editingId === category.id ? (
                  <form
                    action={async (formData) => {
                      await renameCategory(formData);
                      setEditingId(null);
                    }}
                    className="flex flex-1 items-center gap-2"
                  >
                    <input name="id" type="hidden" value={category.id} />
                    <Input
                      aria-label={`Nuevo nombre para ${category.name}`}
                      autoFocus
                      className="h-8"
                      defaultValue={category.name}
                      maxLength={80}
                      name="name"
                      required
                    />
                    <Button aria-label="Guardar nombre" size="icon-sm" type="submit">
                      <Check />
                    </Button>
                    <Button
                      aria-label="Cancelar"
                      onClick={() => setEditingId(null)}
                      size="icon-sm"
                      type="button"
                      variant="ghost"
                    >
                      <X />
                    </Button>
                  </form>
                ) : (
                  <>
                    <span className="flex-1 truncate font-medium text-foreground">
                      {category.name}
                    </span>
                    <Badge variant={category.active ? 'secondary' : 'outline'}>
                      {category.productCount}{' '}
                      {category.productCount === 1 ? 'producto' : 'productos'}
                      {category.active ? '' : ' · Inactiva'}
                    </Badge>
                    <Button
                      aria-label={`Renombrar ${category.name}`}
                      onClick={() => {
                        setConfirmId(null);
                        setEditingId(category.id);
                      }}
                      size="icon-sm"
                      type="button"
                      variant="ghost"
                    >
                      <Pencil />
                    </Button>
                    {category.active ? (
                      confirmId === category.id ? (
                        <form
                          action={async (formData) => {
                            await deactivateCategory(formData);
                            setConfirmId(null);
                          }}
                          className="flex items-center gap-1"
                        >
                          <input name="id" type="hidden" value={category.id} />
                          <Button size="xs" type="submit" variant="destructive">
                            Dar de baja
                          </Button>
                          <Button
                            aria-label="Cancelar baja"
                            onClick={() => setConfirmId(null)}
                            size="icon-xs"
                            type="button"
                            variant="ghost"
                          >
                            <X />
                          </Button>
                        </form>
                      ) : (
                        <Button
                          aria-label={`Dar de baja ${category.name}`}
                          onClick={() => {
                            setEditingId(null);
                            setConfirmId(category.id);
                          }}
                          size="icon-sm"
                          type="button"
                          variant="ghost"
                        >
                          <Archive />
                        </Button>
                      )
                    ) : null}
                  </>
                )}
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
