import { Kbd, KbdGroup } from '@/components/ui/kbd';

const appShortcuts = [
  { keys: ['Ctrl', 'K'], label: 'Buscar o navegar' },
  { keys: ['?'], label: 'Ver todos los atajos' },
  { keys: ['V'], label: 'Vender' },
  { keys: ['P'], label: 'Productos' },
  { keys: ['C'], label: 'Clientes' },
  { keys: ['A'], label: 'Caja' },
  { keys: ['R'], label: 'Reportes' },
  { keys: ['E'], label: 'Equipo' },
  { keys: ['H'], label: 'Historial' },
  { keys: ['D'], label: 'Dashboard' },
];

const posShortcuts = [
  { keys: ['1', '–', '9'], label: 'Agregar producto al carrito' },
  { keys: ['/'], label: 'Enfocar búsqueda' },
  { keys: ['Enter'], label: 'Agregar el primer resultado' },
  { keys: ['F2'], label: 'Enfocar búsqueda' },
  { keys: ['F4'], label: 'Enfocar método de pago' },
  { keys: ['F9'], label: 'Cobrar la venta' },
  { keys: ['Esc'], label: 'Vaciar carrito' },
];

function ShortcutRow({ keys, label }: { keys: string[]; label: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <KbdGroup>
        {keys.map((key) => (
          <Kbd key={key}>{key}</Kbd>
        ))}
      </KbdGroup>
    </div>
  );
}

export function ShortcutsContent({ includePos = true }: { includePos?: boolean }) {
  return (
    <div className="space-y-6">
      <section>
        <h3 className="mb-1 text-xs font-medium text-muted-foreground">Navegación</h3>
        <div className="divide-y divide-border">
          {appShortcuts.map((shortcut, index) => (
            <ShortcutRow key={`${shortcut.label}-${index}`} keys={shortcut.keys} label={shortcut.label} />
          ))}
        </div>
      </section>
      {includePos ? (
        <section>
          <h3 className="mb-1 text-xs font-medium text-muted-foreground">En Vender</h3>
          <div className="divide-y divide-border">
            {posShortcuts.map((shortcut, index) => (
              <ShortcutRow key={`${shortcut.label}-${index}`} keys={shortcut.keys} label={shortcut.label} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
