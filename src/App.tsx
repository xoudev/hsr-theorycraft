/**
 * Coquille de l'application, pensée comme une interface de télé (IPTV) :
 *  - en mode TV (grand écran), l'app tient dans la fenêtre : en-tête (rubriques), contenu, barre des
 *    touches. Pas de défilement de page ; tout se pilote aux flèches ou à la manette (voir ui/tv) ;
 *  - sur téléphone, en-tête compact, menu en feuille et défilement normal, avec un pied de page.
 * Les rubriques sont en haut (4 seulement) : LB / RB passent de l'une à l'autre, comme des chaînes.
 */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { AccountProvider, useAccount } from './store/AccountStore';
import { UiPrefsProvider, useUiPrefs } from './store/uiPrefs';
import { NAV } from './ui/nav';
import { ThemeChoice } from './ui/components/ThemeChoice';
import { href, useRoute, type Route } from './ui/router';
import { ACCOUNT } from './data/box';
import { BoxView } from './ui/views/BoxView';
import { CharacterView } from './ui/views/CharacterView';
import { DropTesterView } from './ui/views/DropTesterView';
import { PlannerView } from './ui/views/PlannerView';
import { DataView } from './ui/views/DataView';
import { CommandPalette } from './ui/components/CommandPalette';
import { Wordmark } from './ui/components/Logo';
import { Button, Kbd, cx } from './ui/components/primitives';
import { ToastProvider } from './ui/toast';
import { useHotkey, useSystemDark } from './ui/hooks';
import { TvInputProvider, useTv } from './ui/tv/TvInput';
import { HintBar, PadGlyph } from './ui/tv/HintBar';

/** Thème réellement affiché (résout « system » via la media query). */
function useEffectiveTheme(): 'light' | 'dark' {
  const { prefs } = useUiPrefs();
  const systemDark = useSystemDark();
  return prefs.theme === 'system' ? (systemDark ? 'dark' : 'light') : prefs.theme;
}

/** Icône « contraste » (disque à moitié plein) : désigne le thème, sans emprunter de bibliothèque d'icônes. */
function ContrastGlyph() {
  return (
    <svg aria-hidden width="18" height="18" viewBox="0 0 18 18">
      <circle cx="9" cy="9" r="7.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M9 1.75a7.25 7.25 0 0 1 0 14.5z" fill="currentColor" />
    </svg>
  );
}

function ThemeToggle() {
  const { update } = useUiPrefs();
  const effective = useEffectiveTheme();
  const next = effective === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      onClick={() => update({ theme: next })}
      aria-label={`Passer au thème ${next === 'dark' ? 'sombre' : 'clair'}`}
      title={`Passer au thème ${next === 'dark' ? 'sombre' : 'clair'}`}
      className="inline-flex h-11 w-11 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink active:bg-surface-3"
    >
      <ContrastGlyph />
    </button>
  );
}

function SearchButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      aria-label="Rechercher un personnage ou une page"
      className="flex min-h-11 items-center gap-3 rounded-md border border-line-strong bg-surface px-3 text-[14px] text-ink-muted transition-colors hover:text-ink active:bg-surface-2"
    >
      <span>Rechercher</span>
      <span className="hidden gap-0.5 sm:flex" aria-hidden>
        <Kbd>Ctrl</Kbd>
        <Kbd>K</Kbd>
      </span>
    </button>
  );
}

function MobileMenu({ route, onClose }: { route: Route; onClose: () => void }) {
  const sheetRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    sheetRef.current?.querySelector<HTMLElement>('a, button')?.focus();
  }, []);
  // Piège à focus minimal : Tab reste dans la feuille tant qu'elle est ouverte ; Échap ferme.
  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key !== 'Tab' || !sheetRef.current) return;
    const items = [...sheetRef.current.querySelectorAll<HTMLElement>('a[href], button, input')].filter((el) => !el.hasAttribute('disabled'));
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  return (
    <div id="mobile-nav" className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu" onKeyDown={onKeyDown}>
      {/* Voile hors tabulation : le bouton « Fermer » et Échap couvrent le clavier. */}
      <button type="button" tabIndex={-1} aria-label="Fermer le menu" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div ref={sheetRef} className="absolute inset-y-0 right-0 flex w-[min(22rem,100vw)] flex-col gap-6 overflow-y-auto bg-surface p-5 shadow-[var(--shadow)]">
        <div className="flex items-center justify-between">
          <p className="text-[13px] text-ink-faint">
            {ACCOUNT.nickname} · UID <span className="num">{ACCOUNT.uid}</span>
          </p>
          <Button variant="secondary" onClick={onClose}>
            Fermer
          </Button>
        </div>
        <nav aria-label="Navigation principale">
          <ul className="space-y-1">
            {NAV.map((it) => {
              const active = it.match.includes(route.name);
              return (
                <li key={it.label}>
                  <a
                    href={href(it.route)}
                    onClick={onClose}
                    aria-current={active ? 'page' : undefined}
                    className={cx(
                      'flex min-h-12 items-center rounded-md px-3 text-[17px] transition-colors',
                      active ? 'bg-surface-2 font-semibold text-ink' : 'text-ink-muted hover:bg-surface-2 hover:text-ink',
                    )}
                  >
                    {it.label}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
        <ThemeChoice name="theme-mobile" />
      </div>
    </div>
  );
}

function Shell() {
  const route = useRoute();
  const { storageWarning, dismissWarning } = useAccount();
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);

  const openPalette = useCallback(() => {
    setMenuOpen(false);
    setPaletteOpen(true);
  }, []);
  useHotkey(
    useCallback((e: KeyboardEvent) => (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k', []),
    useCallback((e: KeyboardEvent) => {
      e.preventDefault();
      setPaletteOpen((o) => !o);
      setMenuOpen(false);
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
  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    menuTriggerRef.current?.focus();
  }, []);

  // Changement de rubrique : haut de page ; au clavier ou à la manette, le focus va au premier élément utile.
  useEffect(() => {
    window.scrollTo(0, 0);
    const input = document.documentElement.dataset.input;
    if (input !== 'keyboard' && input !== 'gamepad') return;
    const frame = requestAnimationFrame(() => document.querySelector<HTMLElement>('#contenu [data-tv-autofocus]')?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [route]);

  const focusMenu = useCallback(() => document.querySelector<HTMLElement>('#nav-principale a[aria-current="page"]')?.focus(), []);
  const stepMenu = useCallback(
    (delta: -1 | 1) => {
      const i = NAV.findIndex((n) => n.match.includes(route.name));
      const next = NAV[(i + delta + NAV.length) % NAV.length];
      if (next) window.location.hash = href(next.route);
    },
    [route.name],
  );
  // Retour sans action propre à la page : on remonte au menu du haut, comme sur une télé.
  const backToMenu = useCallback(() => {
    if (document.activeElement?.closest('#nav-principale')) return;
    focusMenu();
  }, [focusMenu]);

  return (
    <TvInputProvider onSearch={openPalette} onMenuStep={stepMenu} onMenu={focusMenu} onBackFallback={backToMenu}>
    <div className="flex min-h-full flex-col tv:h-full">
      <a href="#contenu" className="sr-only-focusable fixed top-2 left-2 z-50 rounded-md bg-primary px-4 py-2.5 font-semibold text-on-primary">
        Aller au contenu
      </a>
      <header className="sticky top-0 z-30 border-b border-line bg-bg tv:static">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-6 px-4 sm:px-6 tv:max-w-none tv:px-6 xl:tv:px-10">
          <a href={href({ name: 'box' })} className="flex min-h-11 shrink-0 items-center rounded-md" aria-label="HSR Theorycraft, accueil">
            <Wordmark />
          </a>
          <nav id="nav-principale" aria-label="Navigation principale" className="hidden items-center gap-2 lg:flex">
            <MenuShoulder side="LB" />
            <ul className="flex items-center gap-1">
              {NAV.map((it) => {
                const active = it.match.includes(route.name);
                return (
                  <li key={it.label}>
                    {/* Page courante : texte plein + trait or dessous (forme ET couleur, jamais la couleur seule). */}
                    <a
                      href={href(it.route)}
                      aria-current={active ? 'page' : undefined}
                      className={cx(
                        'relative flex min-h-11 items-center rounded-md px-3 text-[14px] transition-colors',
                        active
                          ? 'font-semibold text-ink after:absolute after:inset-x-3 after:-bottom-[10px] after:h-0.5 after:rounded-full after:bg-accent'
                          : 'text-ink-muted hover:bg-surface-2 hover:text-ink active:bg-surface-3',
                      )}
                    >
                      {it.label}
                    </a>
                  </li>
                );
              })}
            </ul>
            <MenuShoulder side="RB" />
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            <p className="mr-3 hidden text-right text-[12px] leading-tight text-ink-faint tv:block">
              <span className="block text-[13px] font-semibold text-ink">{ACCOUNT.nickname}</span>
              UID <span className="num">{ACCOUNT.uid}</span>
            </p>
            <SearchButton onClick={openPalette} />
            <span className="hidden lg:inline-flex">
              <ThemeToggle />
            </span>
            <button
              ref={menuTriggerRef}
              type="button"
              aria-expanded={menuOpen}
              aria-controls="mobile-nav"
              onClick={() => setMenuOpen(true)}
              className={buttonMenuClass}
            >
              Menu
            </button>
          </div>
        </div>
      </header>
      {menuOpen && <MobileMenu route={route} onClose={closeMenu} />}

      <main id="contenu" tabIndex={-1} className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 outline-none sm:px-6 tv:min-h-0 tv:max-w-none tv:overflow-hidden tv:p-0">
        {storageWarning && (
          <div role="alert" className="mb-6 flex items-center justify-between gap-3 rounded-md border border-warn/40 px-4 py-3 text-warn tv:m-4">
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

      <HintBar />
      <footer className="border-t border-line tv:hidden">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-6 text-[13px] text-ink-faint sm:px-6">
          <p>
            Compte {ACCOUNT.nickname} · UID <span className="num">{ACCOUNT.uid}</span> · données stockées sur cet appareil uniquement
          </p>
          <p>
            Données du jeu : StarRailRes et StarRailScore.{' '}
            <a href={href({ name: 'data' })} className="text-ink-muted underline underline-offset-2 hover:text-ink">
              Détails dans Import et réglages
            </a>
          </p>
        </div>
      </footer>
      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}
    </div>
    </TvInputProvider>
  );
}

/** Gâchette affichée à côté des rubriques quand une manette est branchée (LB / RB changent de rubrique). */
function MenuShoulder({ side }: { side: 'LB' | 'RB' }) {
  const { gamepad } = useTv();
  return gamepad ? <PadGlyph wide>{side}</PadGlyph> : null;
}

const buttonMenuClass =
  'inline-flex min-h-11 items-center rounded-md border border-line-strong bg-surface px-4 text-[14px] font-medium text-ink transition-colors hover:bg-surface-2 active:bg-surface-3 lg:hidden';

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
