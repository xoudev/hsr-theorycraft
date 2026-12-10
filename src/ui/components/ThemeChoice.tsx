/**
 * Choix exclusifs courts (thème, affichage) : boutons radio natifs habillés en segment.
 * Radios natives = Tab pour entrer dans le groupe, flèches pour changer, lecture correcte du groupe.
 */
import { CHAR_LAYOUTS, THEMES, useUiPrefs, type CharLayout } from '../../store/uiPrefs';
import { THEME_LABEL } from '../nav';
import { cx } from './primitives';

export function SegmentedChoice<T extends string>({
  legend,
  name,
  options,
  labels,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  options: readonly T[];
  labels: Record<T, string>;
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[13px] font-medium text-ink">{legend}</legend>
      <div className="inline-flex rounded-md border border-line-strong p-0.5">
        {options.map((o) => (
          <label
            key={o}
            className={cx(
              'flex min-h-11 items-center rounded-[7px] px-3.5 text-[14px] transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent',
              value === o ? 'bg-surface-3 font-semibold text-ink' : 'text-ink-muted hover:text-ink',
            )}
          >
            <input type="radio" className="sr-only" name={name} value={o} checked={value === o} onChange={() => onChange(o)} />
            {labels[o]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function ThemeChoice({ name }: { name: string }) {
  const { prefs, update } = useUiPrefs();
  return <SegmentedChoice legend="Thème" name={name} options={THEMES} labels={THEME_LABEL} value={prefs.theme} onChange={(theme) => update({ theme })} />;
}

const LAYOUT_LABEL: Record<CharLayout, string> = { stage: 'Vitrine', classic: 'Classique' };

/** Affichage de la fiche perso : vitrine (perso au centre, reliques autour) ou classique. */
export function CharLayoutChoice() {
  const { prefs, update } = useUiPrefs();
  return (
    <SegmentedChoice legend="Affichage de la fiche" name="char-layout" options={CHAR_LAYOUTS} labels={LAYOUT_LABEL} value={prefs.charLayout} onChange={(charLayout) => update({ charLayout })} />
  );
}
