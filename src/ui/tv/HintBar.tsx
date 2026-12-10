/**
 * Barre des touches, en bas de l'écran en mode TV (comme le bandeau « A Valider · B Retour » d'une box
 * télé). Elle ne montre que des commandes qui existent vraiment : les globales, plus celles que la page
 * affichée a déclarées (`useTvBinding`). Les touches dessinées suivent l'appareil : manette si une manette
 * est branchée, clavier sinon.
 */
import type { ReactNode } from 'react';
import { cx } from '../components/primitives';
import { useTv } from './TvInput';

/** Bouton de manette dessiné (lettre ou gâchette), jamais une couleur seule. */
export function PadGlyph({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <span
      aria-hidden
      className={cx(
        'inline-flex h-6 items-center justify-center border border-line-strong bg-surface-2 text-[11px] font-semibold text-ink',
        wide ? 'min-w-8 rounded-md px-1.5' : 'w-6 rounded-full',
      )}
    >
      {children}
    </span>
  );
}

/** Croix directionnelle. */
function DpadGlyph() {
  return (
    <svg aria-hidden width="22" height="22" viewBox="0 0 22 22" className="text-ink">
      <path d="M8 1h6v7h7v6h-7v7H8v-7H1V8h7z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

function Key({ children }: { children: ReactNode }) {
  return (
    <kbd aria-hidden className="kbd">
      {children}
    </kbd>
  );
}

function Hint({ keys, label }: { keys: ReactNode; label: string }) {
  return (
    <li className="flex items-center gap-2 whitespace-nowrap">
      <span className="flex items-center gap-1">{keys}</span>
      <span>{label}</span>
    </li>
  );
}

export function HintBar() {
  const { gamepad, bindings } = useTv();
  const pad = gamepad;
  const item = bindings.itemPrev && bindings.itemNext ? `${bindings.itemPrev.label} / ${bindings.itemNext.label.toLowerCase()}` : null;
  return (
    <div className="hidden border-t border-line bg-bg tv:block">
      <div className="flex h-12 items-center justify-between gap-6 px-6 text-[13px] text-ink-muted xl:px-10">
        {/* Texte lisible par les lecteurs d'écran : la liste dit les commandes, les dessins sont décoratifs. */}
        <ul aria-label="Commandes disponibles" className="flex min-w-0 items-center gap-x-6 overflow-hidden">
          <Hint keys={pad ? <DpadGlyph /> : <Key>↑↓←→</Key>} label="Se déplacer" />
          <Hint keys={pad ? <PadGlyph>A</PadGlyph> : <Key>Entrée</Key>} label="Valider" />
          <Hint keys={pad ? <PadGlyph>B</PadGlyph> : <Key>Échap</Key>} label={bindings.back?.label ?? 'Retour au menu'} />
          {pad && (
            <Hint
              keys={
                <>
                  <PadGlyph wide>LB</PadGlyph>
                  <PadGlyph wide>RB</PadGlyph>
                </>
              }
              label="Rubriques"
            />
          )}
          {item && (
            <Hint
              keys={
                pad ? (
                  <>
                    <PadGlyph wide>LT</PadGlyph>
                    <PadGlyph wide>RT</PadGlyph>
                  </>
                ) : (
                  <>
                    <Key>Page ↑</Key>
                    <Key>Page ↓</Key>
                  </>
                )
              }
              label={item}
            />
          )}
          <Hint
            keys={
              pad ? (
                <PadGlyph>Y</PadGlyph>
              ) : (
                <>
                  <Key>Ctrl</Key>
                  <Key>K</Key>
                </>
              )
            }
            label="Rechercher"
          />
        </ul>
        <p className="shrink-0 text-ink-faint">{pad ? 'Manette détectée' : 'Branche une manette pour piloter sans clavier'}</p>
      </div>
    </div>
  );
}
