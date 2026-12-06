const ars = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const number = new Intl.NumberFormat('es-AR');

export function formatARS(cents: number) {
  return ars.format(cents / 100);
}

export function formatNumber(value: number) {
  return number.format(value);
}

export function formatDate(value: Date | string) {
  return new Date(value).toLocaleDateString('es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
