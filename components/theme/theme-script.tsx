import { THEME_PRESETS, THEME_STORAGE_KEY } from '@/lib/theme-presets';

const vars = Object.fromEntries(THEME_PRESETS.map((theme) => [theme.id, theme.vars]));

const script = `(function(){try{var t=localStorage.getItem('${THEME_STORAGE_KEY}')||'wise';var m=${JSON.stringify(
  vars,
)};var v=m[t]||m.wise;for(var k in v){document.documentElement.style.setProperty(k,v[k])}}catch(e){}})();`;

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}
