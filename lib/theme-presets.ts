export type ThemePreset = {
  id: string;
  label: string;
  swatch: string;
  vars: Record<string, string>;
};

export const THEME_STORAGE_KEY = 'venta-theme';

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'wise',
    label: 'Wise',
    swatch: '#9fe870',
    vars: {
      '--primary': '#9fe870',
      '--primary-foreground': '#163300',
      '--accent': '#e2f6d5',
      '--accent-foreground': '#163300',
      '--ring': '#163300',
      '--sidebar-primary': '#9fe870',
      '--sidebar-primary-foreground': '#163300',
      '--chart-1': '#9fe870',
      '--color-linen-mist': '#e2f6d5',
    },
  },
  {
    id: 'violet',
    label: 'Violeta',
    swatch: '#c4b5fd',
    vars: {
      '--primary': '#c4b5fd',
      '--primary-foreground': '#2e1065',
      '--accent': '#ede9fe',
      '--accent-foreground': '#3b0764',
      '--ring': '#7c3aed',
      '--sidebar-primary': '#c4b5fd',
      '--sidebar-primary-foreground': '#2e1065',
      '--chart-1': '#c4b5fd',
      '--color-linen-mist': '#ede9fe',
    },
  },
  {
    id: 'ocean',
    label: 'Océano',
    swatch: '#7dd3fc',
    vars: {
      '--primary': '#7dd3fc',
      '--primary-foreground': '#082f49',
      '--accent': '#e0f2fe',
      '--accent-foreground': '#0c4a6e',
      '--ring': '#0369a1',
      '--sidebar-primary': '#7dd3fc',
      '--sidebar-primary-foreground': '#082f49',
      '--chart-1': '#7dd3fc',
      '--color-linen-mist': '#e0f2fe',
    },
  },
  {
    id: 'ember',
    label: 'Ámbar',
    swatch: '#fdba74',
    vars: {
      '--primary': '#fdba74',
      '--primary-foreground': '#431407',
      '--accent': '#ffedd5',
      '--accent-foreground': '#7c2d12',
      '--ring': '#c2410c',
      '--sidebar-primary': '#fdba74',
      '--sidebar-primary-foreground': '#431407',
      '--chart-1': '#fdba74',
      '--color-linen-mist': '#ffedd5',
    },
  },
];
