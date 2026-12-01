'use client';

import { useEffect, useState } from 'react';
import { Check, Palette } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  THEME_PRESETS,
  THEME_STORAGE_KEY,
  type ThemePreset,
} from '@/lib/theme-presets';

function applyTheme(theme: ThemePreset) {
  for (const [key, value] of Object.entries(theme.vars)) {
    document.documentElement.style.setProperty(key, value);
  }
  document.documentElement.dataset.theme = theme.id;
  localStorage.setItem(THEME_STORAGE_KEY, theme.id);
}

export function ThemeSwitcher() {
  const [active, setActive] = useState('wise');

  /* eslint-disable react-hooks/set-state-in-effect -- hydrate active theme from localStorage */
  useEffect(() => {
    setActive(localStorage.getItem(THEME_STORAGE_KEY) ?? 'wise');
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button aria-label="Cambiar tema" size="icon-sm" variant="ghost" />}
      >
        <Palette />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Tema de color</DropdownMenuLabel>
          {THEME_PRESETS.map((theme) => (
            <DropdownMenuItem
              key={theme.id}
              onClick={() => {
                applyTheme(theme);
                setActive(theme.id);
              }}
            >
              <span
                className="size-3 rounded-full border border-forest-ink/20"
                style={{ background: theme.swatch }}
              />
              <span>{theme.label}</span>
              {active === theme.id ? <Check className="ml-auto size-4" /> : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
