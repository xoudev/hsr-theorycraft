/**
 * Coquille de l'application (v4, complétée en v5), sur le modèle des interfaces de télé (Google TV, Android TV) :
 *  - grand écran (mode TV) : pas d'en-tête. Un rail d'icônes à gauche (toujours sombre) se déplie avec ses
 *    libellés quand il a le focus ; tout le reste de l'écran est au contenu. Depuis la v5 les pages
 *    défilent (vitrines façon site de lancement) ; flèches et manette restent la commande principale
 *    (voir ui/tv). LB / RB changent de rubrique, Start ou Retour (sans action propre à la page) ramènent au rail ;
 *  - v5 : changement de page animé (View Transitions, voir router.ts et index.css), écran d'ouverture
 *    une fois par session (components/motion.tsx) ;
 *  - téléphone : la même navigation devient une barre en bas d'écran, la page défile normalement.
 * Le thème ne se règle plus dans la coquille : il est dans Réglages > Apparence.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { AccountProvider, useAccount } from './store/AccountStore';
import { UiPrefsProvider } from './store/uiPrefs';
import { NAV } from './ui/nav';
import { href, useRoute, type Route } from './ui/router';
import { ACCOUNT } from './data/box';
import { BoxView } from './ui/views/BoxView';
import { CharacterView } from './ui/views/CharacterView';
import { DropTesterView } from './ui/views/DropTesterView';
import { PlannerView } from './ui/views/PlannerView';
import { DataView } from './ui/views/DataView';
import { CommandPalette } from './ui/components/CommandPalette';
import { LogoMark } from './ui/components/Logo';
import { NavIcon } from './ui/components/NavIcon';
import { Button, cx } from './ui/components/primitives';
import { ToastProvider } from './ui/toast';
import { useHotkey } from './ui/hooks';
import { TvInputProvider } from './ui/tv/TvInput';
import { navigableElements } from './ui/tv/spatialNav';
import { Intro, RailSweep } from './ui/components/motion';

/** Lien de navigation visible (le rail en mode TV, la barre du bas ailleurs) pour la rubrique courante. */
function currentNavLink(): HTMLElement | null {
  const links = [...document.querySelectorAll<HTMLElement>('[data-main-nav] a[aria-current="page"]')];
  return links.find((el) => el.getClientRects().length > 0) ?? null;
}

/**
 * Rail (mode TV). Droite depuis le rail : retour à l'élément du contenu qui avait le focus avant,
 * comme sur une télé (on ne « saute » pas au hasard dans la page).
 */
function Rail({ route, onSearch, lastContentFocus }: { route: Route; onSearch: () => void; lastContentFocus: () => HTMLElement | null }) {
  const onKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      return;
    }
    if (e.key !== 'ArrowRight') return;
    e.preventDefault();
    const back = lastContentFocus();
    const target =
      back && back.isConnected && back.getClientRects().length > 0
        ? back
        : (document.querySelector<HTMLElement>('#contenu [data-tv-autofocus]') ?? navigableElements(document.getElementById('contenu') ?? document)[0] ?? null);
    target?.focus({ preventScroll: false });
  };
  const item = 'rail-item relative flex min-h-14 items-center gap-5 rounded-xl px-[0.95rem] text-meta transition-colors';
  return (
    <nav
      data-main-nav
      id="nav-principale"
      aria-label="Navigation principale"
      // Aux flèches, on entre dans le rail par la rubrique courante (pas par l'entrée la plus proche).
      data-tv-entry='a[aria-current="page"]'
      onKeyDown={onKeyDown}
      className="app-rail vt-rail stage fixed inset-y-0 left-0 z-40 hidden flex-col overflow-hidden border-r border-line bg-bg py-[4vh] whitespace-nowrap tv:flex"
    >
      <a href={href({ name: 'box' })} className="rail-item mx-3 flex min-h-14 items-center gap-4 rounded-xl px-[0.7rem]" aria-label="HSR Theorycraft, accueil">
        <LogoMark size={36} />
        <span aria-hidden className="rail-label text-[1rem] font-semibold">
          HSR <span className="font-normal text-ink-muted">Theorycraft</span>
        </span>
      </a>
      <ul className="mt-[5vh] flex flex-col gap-1.5 px-3">
        <li>
          <button type="button" onClick={onSearch} aria-haspopup="dialog" className={cx(item, 'w-full text-left text-ink-muted hover:bg-surface-2 hover:text-ink')}>
            <NavIcon name="search" />
            <span className="rail-label">Rechercher</span>
          </button>
        </li>
        {NAV.map((it) => {
          const active = it.match.includes(route.name);
          return (
            <li key={it.label}>
              {/* Rubrique courante : pastille de fond + trait or + gras (forme ET couleur), visible aussi replié. */}
              <a
                href={href(it.route)}
                aria-current={active ? 'page' : undefined}
                className={cx(
                  item,
                  active
                    ? 'bg-surface-3 font-semibold text-ink before:absolute before:top-3 before:bottom-3 before:-left-3 before:w-[3px] before:rounded-full before:bg-accent'
                    : 'text-ink-muted hover:bg-surface-2 hover:text-ink active:bg-surface-3',
                )}
              >
                <NavIcon name={it.icon} />
                <span className="rail-label">{it.label}</span>
              </a>
            </li>
          );
        })}
      </ul>
      {/* Compte : avatar à l'initiale (pas de photo inventée), pseudo et UID visibles une fois le rail déplié. */}
      <div className="mt-auto flex items-center gap-4 px-[1.45rem]">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-3 text-[1.05rem] font-semibold text-ink">
          {ACCOUNT.nickname.charAt(0).toUpperCase()}
        </span>
        <span className="rail-label leading-tight">
          <span className="block text-meta font-semibold text-ink">{ACCOUNT.nickname}</span>
          <span className="block text-[0.875rem] text-ink-muted">
            UID <span className="num">{ACCOUNT.uid}</span>
          </span>
        </span>
      </div>
    </nav>
  );
}

/** Barre du bas (téléphone et petites fenêtres) : les mêmes rubriques, icône + libellé court. */
function BottomBar({ route, onSearch }: { route: Route; onSearch: () => void }) {
  const item = 'flex min-h-16 flex-1 flex-col items-center justify-center gap-1 rounded-lg px-1 text-[12px] transition-colors';
  return (
    <nav data-main-nav aria-label="Navigation principale" className="vt-bottombar stage fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] tv:hidden">
      <ul className="mx-auto flex max-w-[640px] items-stretch gap-1 px-2 py-1">
        {NAV.map((it) => {
          const active = it.match.includes(route.name);
          return (
            <li key={it.label} className="flex flex-1">
              <a
                href={href(it.route)}
                aria-current={active ? 'page' : undefined}
                aria-label={it.label}
                className={cx(item, active ? 'font-semibold text-ink' : 'text-ink-muted hover:text-ink active:bg-surface-2')}
              >
                {/* Marqueur de la rubrique courante : pastille derrière l'icône (forme) + gras (poids). */}
                <span className={cx('flex h-8 w-14 items-center justify-center rounded-full', active && 'bg-surface-3')}>
                  <NavIcon name={it.icon} size={22} />
                </span>
                <span aria-hidden>{it.short}</span>
              </a>
            </li>
          );
        })}
        <li className="flex flex-1">
          <button type="button" onClick={onSearch} aria-haspopup="dialog" aria-label="Rechercher" className={cx(item, 'text-ink-muted hover:text-ink active:bg-surface-2')}>
            <span className="flex h-8 w-14 items-center justify-center">
              <NavIcon name="search" size={22} />
            </span>
            <span aria-hidden>Chercher</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}

function Shell() {
  const route = useRoute();
  const { storageWarning, dismissWarning } = useAccount();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const lastContent = useRef<HTMLElement | null>(null);

  const openPalette = useCallback(() => setPaletteOpen(true), []);
  useHotkey(
    useCallback((e: KeyboardEvent) => (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k', []),
    useCallback((e: KeyboardEvent) => {
      e.preventDefault();
      setPaletteOpen((o) => !o);
    }, []),
    { allowInFields: true },
  );
  useHotkey(
    useCallback((e: KeyboardEvent) => e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey, []),
    useCallback(
      (e: KeyboardEvent) => {
        e.preventDefault();
        openPalette();
      },
      [openPalette],
    ),
    { enabled: !paletteOpen },
  );

  // Dernier élément du contenu qui a eu le focus : le rail y revient (flèche droite).
  useEffect(() => {
    const main = document.getElementById('contenu');
    const onFocus = (e: FocusEvent) => {
      if (e.target instanceof HTMLElement && e.target !== main) lastContent.current = e.target;
    };
    main?.addEventListener('focusin', onFocus);
    return () => main?.removeEventListener('focusin', onFocus);
  }, []);

  // Changement de rubrique : haut de page avant l'image « après » de la transition (effet de mise en page) ;
  // au clavier ou à la manette, le focus va au premier élément utile.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    lastContent.current = null;
    const input = document.documentElement.dataset.input;
    if (input !== 'keyboard' && input !== 'gamepad') return;
    const frame = requestAnimationFrame(() => document.querySelector<HTMLElement>('#contenu [data-tv-autofocus]')?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [route]);

  const focusMenu = useCallback(() => currentNavLink()?.focus(), []);
  const stepMenu = useCallback(
    (delta: -1 | 1) => {
      const i = NAV.findIndex((n) => n.match.includes(route.name));
      const next = NAV[(i + delta + NAV.length) % NAV.length];
      if (next) window.location.hash = href(next.route);
    },
    [route.name],
  );
  // Retour sans action propre à la page : on remonte au rail, comme sur une télé.
  const backToMenu = useCallback(() => {
    if (document.activeElement?.closest('[data-main-nav]')) return;
    focusMenu();
  }, [focusMenu]);

  return (
    <TvInputProvider onSearch={openPalette} onMenuStep={stepMenu} onMenu={focusMenu} onBackFallback={backToMenu}>
      <div className="app relative min-h-full">
        {/* Le routeur lit le hash : on ne le change pas (sinon « #contenu » renverrait à l'accueil), on déplace le focus. */}
        <a
          href="#contenu"
          onClick={(e) => {
            e.preventDefault();
            document.getElementById('contenu')?.focus();
          }}
          className="sr-only-focusable fixed top-2 left-2 z-50 rounded-md bg-primary px-4 py-2.5 font-semibold text-on-primary">
          Aller au contenu
        </a>
        <Rail route={route} onSearch={openPalette} lastContentFocus={() => lastContent.current} />
        {/* Voile sous le rail déplié : le contenu recule, le menu passe devant. Décoratif. */}
        <div aria-hidden className="rail-scrim pointer-events-none fixed inset-0 z-30 hidden bg-black/60 tv:block" />

        <RailSweep key={href(route)} />
        <main id="contenu" tabIndex={-1} className="relative min-h-full pb-24 outline-none tv:pb-0 tv:pl-[var(--rail-w)]">
          {storageWarning && (
            <div role="alert" className="mx-4 mt-4 flex items-center justify-between gap-3 rounded-md border border-warn/40 bg-surface px-4 py-3 text-warn tv:absolute tv:top-4 tv:right-6 tv:z-20 tv:mx-0 tv:mt-0 tv:max-w-lg">
              <span>{storageWarning}</span>
              <Button variant="ghost" onClick={dismissWarning}>
                Compris
              </Button>
            </div>
          )}
          {route.name === 'box' && <BoxView />}
          {route.name === 'char' && <CharacterView key={route.profileId} profileId={route.profileId} />}
          {route.name === 'drop' && <DropTesterView {...(route.profileId ? { initialTarget: route.profileId } : {})} />}
          {route.name === 'plan' && <PlannerView />}
          {route.name === 'data' && <DataView />}
        </main>

        <BottomBar route={route} onSearch={openPalette} />
        {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}
        <Intro />
      </div>
    </TvInputProvider>
  );
}

export function App() {
  return (
    <AccountProvider>
      <UiPrefsProvider>
        <ToastProvider>
          <Shell />
        </ToastProvider>
      </UiPrefsProvider>
    </AccountProvider>
  );
}
