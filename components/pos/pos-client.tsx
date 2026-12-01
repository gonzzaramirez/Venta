'use client';

import { useEffect, useState } from 'react';
import { createSale } from '@/app/actions/sales';

type PosProduct = {
  id: string;
  name: string;
  salePriceCents: number;
  stockQuantity: string;
};

export function PosClient({ products }: { products: PosProduct[] }) {
  const [cart, setCart] = useState<Array<PosProduct & { quantity: number }>>([]);
  const [discount, setDiscount] = useState('0');
  const [message, setMessage] = useState('');

  const add = (product: PosProduct) => {
    setMessage('');
    setCart((current) => {
      const existing = current.find((line) => line.id === product.id);
      if (existing) {
        return current.map((line) =>
          line.id === product.id ? { ...line, quantity: line.quantity + 1 } : line,
        );
      }
      return [...current, { ...product, quantity: 1 }];
    });
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
      const index = Number(event.key) - 1;
      if (index >= 0 && index < 9 && products[index]) add(products[index]);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [products]);

  const subtotal = cart.reduce((sum, line) => sum + line.salePriceCents * line.quantity, 0);
  const total = Math.max(0, subtotal - Math.max(0, Math.round(Number(discount.replace(',', '.')) * 100)));

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <section className="rounded-xl border border-neutral-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold text-neutral-900">Venta rápida</h2>
        <p className="mt-1 text-sm text-neutral-600">Tocá un producto o usá las teclas 1 a 9.</p>
        {products.length === 0 ? (
          <p className="mt-8 text-sm text-neutral-500">
            Marcá «Mostrar en venta rápida» al cargar un producto.
          </p>
        ) : (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {products.slice(0, 9).map((product, index) => (
              <button
                key={product.id}
                type="button"
                onClick={() => add(product)}
                className="flex min-h-24 flex-col justify-between rounded-lg border border-neutral-200 bg-white p-4 text-left transition-colors hover:border-neutral-900"
              >
                <span className="text-xs font-medium text-neutral-400">{index + 1}</span>
                <span className="text-sm font-medium leading-tight text-neutral-900">{product.name}</span>
                <span className="text-sm text-neutral-600">${(product.salePriceCents / 100).toFixed(2)}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-neutral-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold text-neutral-900">Carrito</h2>
        <div className="mt-5 min-h-32 divide-y divide-neutral-100">
          {cart.length === 0 ? (
            <p className="text-sm text-neutral-500">Sin productos.</p>
          ) : (
            cart.map((line) => (
              <div key={line.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium text-neutral-900">{line.name}</p>
                  <p className="text-neutral-500">{line.quantity} u.</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setCart((current) =>
                        current
                          .map((item) =>
                            item.id === line.id ? { ...item, quantity: item.quantity - 1 } : item,
                          )
                          .filter((item) => item.quantity > 0),
                      )
                    }
                    className="size-7 rounded-md border border-neutral-300 text-neutral-700"
                  >
                    −
                  </button>
                  <span className="w-20 text-right font-medium text-neutral-900">
                    ${((line.salePriceCents * line.quantity) / 100).toFixed(2)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        <form action={createSale} className="mt-6 flex flex-col gap-4" onSubmit={() => setMessage('')}>
          <input type="hidden" name="items" value={JSON.stringify(cart.map(({ id, quantity }) => ({ productId: id, quantity })))} />
          <label className="flex flex-col gap-2 text-sm text-neutral-700">
            <span className="font-medium text-neutral-900">Descuento</span>
            <input
              name="discount"
              value={discount}
              onChange={(event) => setDiscount(event.target.value)}
              inputMode="decimal"
              className="w-full rounded-lg border border-neutral-300 px-3 py-2 outline-none focus:border-neutral-900"
            />
          </label>
          <label className="flex flex-col gap-2 text-sm text-neutral-700">
            <span className="font-medium text-neutral-900">Método de pago</span>
            <select name="method" className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 outline-none focus:border-neutral-900">
              <option value="cash">Efectivo</option>
              <option value="debit">Débito</option>
              <option value="credit">Crédito</option>
              <option value="transfer">Transferencia</option>
              <option value="mercadopago">Mercado Pago</option>
              <option value="other">Otro</option>
            </select>
          </label>
          <div className="flex items-center justify-between border-t border-neutral-200 pt-4 text-lg font-semibold text-neutral-900">
            <span>Total</span>
            <span>${(total / 100).toFixed(2)}</span>
          </div>
          <button
            type="submit"
            disabled={cart.length === 0}
            className="rounded-lg bg-neutral-900 px-4 py-3 text-sm font-medium text-white hover:bg-neutral-800 disabled:cursor-not-allowed disabled:bg-neutral-300"
          >
            Cobrar
          </button>
          {message && <p className="text-sm text-red-600">{message}</p>}
        </form>
      </section>
    </div>
  );
}
