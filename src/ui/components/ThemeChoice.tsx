/** Choix explicite du thème (Système / Clair / Sombre) : boutons radio natifs habillés en segment. */
import { THEMES, useUiPrefs } from '../../store/uiPrefs';
import { THEME_LABEL } from '../nav';
import { cx } from './primitives';

export function ThemeChoice({ name }: { name: string }) {
  const { prefs, update } = useUiPrefs();
  return (
    <fieldset>
      <legend className="mb-1.5 text-[13px] font-medium text-ink">Thème</legend>
      <div className="inline-flex rounded-md border border-line-strong p-0.5">
        {THEMES.map((t) => (
          <label
            key={t}
            className={cx(
              'flex min-h-11 items-center rounded-[7px] px-3.5 text-[14px] transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent',
              prefs.theme === t ? 'bg-surface-3 font-semibold text-ink' : 'text-ink-muted hover:text-ink',
            )}
          >
            <input type="radio" className="sr-only" name={name} value={t} checked={prefs.theme === t} onChange={() => update({ theme: t })} />
            {THEME_LABEL[t]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
