/**
 * Coquille de l'application v7 « Express » : la navigation est une ligne de métro.
 *  - grand écran (mode TV) : une barre de ligne fixe en haut. Les rubriques sont des stations reliées
 *    par la voie ; la station courante porte la rame (pastille rouge Express) qui glisse d'une station à
 *    l'autre au changement de rubrique. Logo à gauche, recherche et compte à droite. Flèche bas depuis
 *    la barre : retour à l'élément du contenu qui avait le focus. LB / RB changent de rubrique, Start ou
 *    Retour (sans action propre à la page) ramènent à la barre ;
 *  - téléphone : la même ligne en bas d'écran (stations, libellés courts, recherche).
 * Changement de page animé (View Transitions, voir router.ts et index.css), écran d'ouverture une fois par session.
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
import { Button, Kbd, cx } from './ui/components/primitives';
import { ToastProvider } from './ui/toast';
import { useHotkey } from './ui/hooks';
import { TvInputProvider } from './ui/tv/TvInput';
import { navigableElements } from './ui/tv/spatialNav';
import { Intro, RailSweep } from './ui/components/motion';

/** Lien de navigation visible (la barre du haut en mode TV, celle du bas ailleurs) pour la rubrique courante. */
function currentNavLink(): HTMLElement | null {
  const links = [...document.querySelectorAll<HTMLElement>('[data-main-nav] a[aria-current="page"]')];
  return links.find((el) => el.getClientRects().length > 0) ?? null;
}

/** Station de la ligne : pastille sur la voie ; la station courante porte la rame (forme + couleur + gras). */
function StationDot({ current }: { current: boolean }) {
  return (
    <span aria-hidden className={cx('station-dot', current && 'border-accent')}>
      {current && <span className="nav-train" />}
    </span>
  );
}

/**
 * Barre de ligne (mode TV). Bas depuis la barre : retour à l'élément du contenu qui avait le focus avant,
 * comme sur une télé (on ne « saute » pas au hasard dans la page). Haut : rien au-dessus.
 */
function LineBar({ route, onSearch, lastContentFocus }: { route: Route; onSearch: () => void; lastContentFocus: () => HTMLElement | null }) {
  const onKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      return;
    }
    if (e.key !== 'ArrowDown') return;
    e.preventDefault();
    const back = lastContentFocus();
    const target =
      back && back.isConnected && back.getClientRects().length > 0
        ? back
        : (document.querySelector<HTMLElement>('#contenu [data-tv-autofocus]') ?? navigableElements(document.getElementById('contenu') ?? document)[0] ?? null);
    target?.focus({ preventScroll: false });
  };
  return (
    <nav
      data-main-nav
      data-tv-bar
      id="nav-principale"
      aria-label="Navigation principale"
      // Aux flèches, on entre dans la barre par la rubrique courante (pas par l'entrée la plus proche).
      data-tv-entry='a[aria-current="page"]'
      onKeyDown={onKeyDown}
      className="vt-rail stage fixed inset-x-0 top-0 z-40 hidden h-[var(--bar-h)] items-center gap-[2.5vw] border-b border-line bg-bg px-[3vw] whitespace-nowrap tv:flex"
    >
      <a href={href({ name: 'box' })} className="tv-pill -ml-2 flex min-h-12 items-center gap-3 rounded-md px-2" aria-label="HSR Theorycraft, accueil">
        <LogoMark size={34} />
        {/* Nom en toutes lettres à partir de 1400 px ; en dessous, le logo seul (son nom accessible reste complet). */}
        <span aria-hidden className="display hidden text-[1.6rem] uppercase min-[1400px]:inline">
          HSR <span className="text-ink-muted">Theorycraft</span>
        </span>
      </a>
      <ul className="flex items-center">
        {NAV.map((it, i) => {
          const active = it.match.includes(route.name);
          return (
            <li key={it.label} className="flex items-center">
              {/* Voie entre deux stations. Décorative. */}
              {i > 0 && <span aria-hidden className="h-[3px] w-[clamp(1rem,2.2vw,3rem)] bg-line-strong" />}
              <a
                href={href(it.route)}
                aria-current={active ? 'page' : undefined}
                className={cx(
                  'tv-pill flex min-h-12 items-center gap-3 rounded-md px-3 text-meta transition-colors',
                  active ? 'font-bold text-ink' : 'text-ink-muted hover:bg-surface-2 hover:text-ink active:bg-surface-3',
                )}
              >
                <StationDot current={active} />
                <span>{it.label}</span>
              </a>
            </li>
          );
        })}
      </ul>
      <div className="ml-auto flex items-center gap-[1.5vw]">
        <button
          type="button"
          onClick={onSearch}
          aria-haspopup="dialog"
          aria-label="Rechercher"
          className="tv-pill flex min-h-12 min-w-12 items-center justify-center gap-3 rounded-md border border-line-strong px-3 text-meta text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink min-[1280px]:px-4"
        >
          <NavIcon name="search" size={22} />
          <span aria-hidden className="hidden min-[1280px]:inline">
            Rechercher
          </span>
          <span aria-hidden className="hidden min-[1280px]:inline">
            <Kbd>Ctrl K</Kbd>
          </span>
        </button>
        {/* Compte : initiale (pas de photo inventée), pseudo et UID (texte à partir de 1280 px). */}
        <span className="flex items-center gap-3" title={`${ACCOUNT.nickname}, UID ${ACCOUNT.uid}`}>
          <span aria-hidden className="display flex size-10 items-center justify-center rounded-full bg-surface-3 text-[1.35rem] text-ink">
            {ACCOUNT.nickname.charAt(0).toUpperCase()}
          </span>
          <span className="hidden leading-tight min-[1280px]:block">
            <span className="block text-[0.95rem] font-semibold text-ink">{ACCOUNT.nickname}</span>
            <span className="block text-[0.8125rem] text-ink-muted">
              UID <span className="num">{ACCOUNT.uid}</span>
            </span>
          </span>
        </span>
      </div>
    </nav>
  );
}

/** Ligne du bas (téléphone et petites fenêtres) : les mêmes stations, libellé court, plus la recherche. */
function BottomBar({ route, onSearch }: { route: Route; onSearch: () => void }) {
  const item = 'relative z-10 flex min-h-16 flex-1 flex-col items-center justify-center gap-1.5 rounded-md px-1 text-[12px] transition-colors';
  return (
    <nav data-main-nav aria-label="Navigation principale" className="vt-bottombar stage fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] tv:hidden">
      <div className="relative mx-auto max-w-[640px] px-2 py-1">
        {/* Voie qui relie les stations (du centre de la première au centre de la dernière). Décorative. */}
        <span aria-hidden className="absolute top-[1.55rem] right-[12%] left-[12%] h-[3px] bg-line-strong" />
        <ul className="relative flex items-stretch gap-1">
          {NAV.map((it) => {
            const active = it.match.includes(route.name);
            return (
              <li key={it.label} className="flex flex-1">
                <a
                  href={href(it.route)}
                  aria-current={active ? 'page' : undefined}
                  aria-label={it.label}
                  className={cx(item, active ? 'font-bold text-ink' : 'text-ink-muted hover:text-ink active:bg-surface-2')}
                >
                  <StationDot current={active} />
                  <span aria-hidden>{it.short}</span>
                </a>
              </li>
            );
          })}
          <li className="flex flex-1">
            <button type="button" onClick={onSearch} aria-haspopup="dialog" aria-label="Rechercher" className={cx(item, 'text-ink-muted hover:text-ink active:bg-surface-2')}>
              <span className="flex h-[0.95rem] items-center bg-bg px-1">
                <NavIcon name="search" size={18} />
              </span>
              <span aria-hidden>Chercher</span>
            </button>
          </li>
        </ul>
      </div>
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

  // Dernier élément du contenu qui a eu le focus : la barre de ligne y revient (flèche bas).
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
  // Retour sans action propre à la page : on remonte à la barre de ligne, comme sur une télé.
  const backToMenu = useCallback(() => {
    if (document.activeElement?.closest('[data-main-nav]')) return;
    focusMenu();
  }, [focusMenu]);

  return (
    <TvInputProvider onSearch={openPalette} onMenuStep={stepMenu} onMenu={focusMenu} onBackFallback={backToMenu}>
      <div className="app relative min-h-full">
        {/* Le routeur lit le hash : on ne le change pas (sinon « #contenu » renverrait à l'accueil), on déplace le focus. */}
        {/* data-tv-ignore : atteint au premier Tab, jamais aux flèches (il couvre le logo de la barre). */}
        <a
          href="#contenu"
          data-tv-ignore
          onClick={(e) => {
            e.preventDefault();
            document.getElementById('contenu')?.focus();
          }}
          className="sr-only-focusable fixed top-2 left-2 z-50 rounded-md bg-primary px-4 py-2.5 font-semibold text-on-primary">
          Aller au contenu
        </a>
        <LineBar route={route} onSearch={openPalette} lastContentFocus={() => lastContent.current} />

        <RailSweep key={href(route)} />
        <main id="contenu" tabIndex={-1} className="relative min-h-full pb-24 outline-none tv:pt-[var(--bar-h)] tv:pb-0">
          {storageWarning && (
            <div role="alert" className="mx-4 mt-4 flex items-center justify-between gap-3 rounded-md border border-warn/40 bg-surface px-4 py-3 text-warn tv:absolute tv:top-[calc(var(--bar-h)+1rem)] tv:right-6 tv:z-20 tv:mx-0 tv:mt-0 tv:max-w-lg">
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
