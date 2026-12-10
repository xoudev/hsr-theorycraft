import { useCallback, useEffect, useRef, useState } from 'react';
import { AccountProvider, useAccount } from './store/AccountStore';
import { UiPrefsProvider, useUiPrefs } from './store/uiPrefs';
import { href, useRoute, type Route } from './ui/router';
import { ACCOUNT } from './data/box';
import { BOX, profileDisplayName } from './data/gameData';
import { BoxView } from './ui/views/BoxView';
import { CharacterView } from './ui/views/CharacterView';
import { DropTesterView } from './ui/views/DropTesterView';
import { PlannerView } from './ui/views/PlannerView';
import { DataView } from './ui/views/DataView';
import { CommandPalette } from './ui/components/CommandPalette';
import { LogoMark, Wordmark } from './ui/components/Logo';
import { Button, CharIcon, Kbd, cx } from './ui/components/primitives';
import { ToastProvider } from './ui/toast';
import { useHotkey } from './ui/hooks';

const NAV: { group: string; items: { route: Route; label: string; match: Route['name'][] }[] }[] = [
  { group: 'Compte', items: [{ route: { name: 'box' }, label: 'Ma Box', match: ['box', 'char'] }] },
  {
    group: 'Outils',
    items: [
      { route: { name: 'drop' }, label: 'Testeur de drop', match: ['drop'] },
      { route: { name: 'plan' }, label: 'Équipes & Farm', match: ['plan'] },
    ],
  },
  { group: 'Données', items: [{ route: { name: 'data' }, label: 'Import, export & réglages', match: ['data'] }] },
];

const nameOf = (id: string) => {
  const p = BOX.find((b) => b.id === id);
  return p ? profileDisplayName(p) : id;
};

function NavLinks({ current, onNavigate }: { current: Route; onNavigate?: () => void }) {
  const { prefs } = useUiPrefs();
  const recent = prefs.recentProfiles.slice(0, 5);
  return (
    <nav aria-label="Navigation principale" className="space-y-5">
      {NAV.map((g) => (
        <div key={g.group}>
          <p className="mb-1 px-2 text-[12px] font-medium text-ink-faint">{g.group}</p>
          <ul className="space-y-0.5">
            {g.items.map((it) => {
              const active = it.match.includes(current.name);
              return (
                <li key={it.label}>
                  {/* Barre gauche dorée = page courante (vrai état), doublée par la graisse du texte. */}
                  <a
                    href={href(it.route)}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={cx(
                      'flex min-h-10 items-center rounded-sm border-l-2 px-2 text-[14px]',
                      active ? 'border-accent bg-surface-2 font-semibold text-ink' : 'border-transparent text-ink-muted hover:bg-surface-2 hover:text-ink active:bg-surface-3',
                    )}
                  >
                    {it.label}
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {recent.length > 0 && (
        <div>
          <p className="mb-1 px-2 text-[12px] font-medium text-ink-faint">Consultés récemment</p>
          <ul className="space-y-0.5">
            {recent.map((id) => {
              const active = current.name === 'char' && current.profileId === id;
              return (
                <li key={id}>
                  <a
                    href={href({ name: 'char', profileId: id })}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={cx('flex min-h-10 items-center gap-2 rounded-sm px-2 text-[13px]', active ? 'bg-surface-2 text-ink' : 'text-ink-muted hover:bg-surface-2 hover:text-ink')}
                  >
                    <CharIcon profileId={id} size={24} />
                    <span className="truncate">{nameOf(id)}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </nav>
  );
}

function SearchButton({ onClick, compact = false }: { onClick: () => void; compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      className={cx(
        'flex min-h-10 items-center gap-2 rounded-sm border border-line bg-bg px-2.5 text-[13px] text-ink-muted hover:border-line-strong hover:text-ink active:bg-surface-2',
        compact ? '' : 'w-full justify-between',
      )}
    >
      <span>Rechercher</span>
      {!compact && (
        <span className="flex gap-0.5">
          <Kbd>Ctrl</Kbd>
          <Kbd>K</Kbd>
        </span>
      )}
    </button>
  );
}

function Shell() {
  const route = useRoute();
  const { storageWarning, dismissWarning } = useAccount();
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const openPalette = useCallback(() => {
    setMenuOpen(false);
    setPaletteOpen(true);
  }, []);
  useHotkey(
    useCallback((e: KeyboardEvent) => (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k', []),
    useCallback(
      (e: KeyboardEvent) => {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        setMenuOpen(false);
      },
      [],
    ),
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

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    // Le focus entre dans le menu à l'ouverture (lecteurs d'écran, clavier).
    document.querySelector<HTMLElement>('#mobile-nav a')?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);
  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route]);

  const account = (
    <p className="num px-2 text-[12px] text-ink-faint">
      {ACCOUNT.nickname} · UID {ACCOUNT.uid}
    </p>
  );

  return (
    <div className="min-h-full lg:grid lg:grid-cols-[236px_1fr]">
      <a href="#contenu" className="sr-only-focusable fixed top-2 left-2 z-50 rounded-sm bg-accent px-3 py-2 font-semibold text-bg">
        Aller au contenu
      </a>
      <aside className="sticky top-0 hidden h-screen flex-col gap-5 overflow-y-auto border-r border-line bg-surface px-3 py-4 lg:flex">
        <div className="space-y-1.5">
          <a href={href({ name: 'box' })} className="block rounded-sm px-1 py-1" aria-label="HSR Theorycraft, accueil">
            <Wordmark />
          </a>
          {account}
        </div>
        <SearchButton onClick={openPalette} />
        <NavLinks current={route} />
        <p className="mt-auto px-2 text-[12px] leading-relaxed text-ink-faint">
          <Kbd>/</Kbd> recherche · <Kbd>←</Kbd> <Kbd>→</Kbd> perso précédent / suivant sur une fiche
        </p>
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-line bg-surface px-3 py-2 lg:hidden">
        <a href={href({ name: 'box' })} className="flex min-h-10 items-center gap-2" aria-label="HSR Theorycraft, accueil">
          <LogoMark size={30} />
          <span className="font-display text-[17px] font-semibold">HSR Theorycraft</span>
        </a>
        <div className="flex gap-2">
          <SearchButton onClick={openPalette} compact />
          <button
            ref={triggerRef}
            type="button"
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            onClick={() => setMenuOpen((o) => !o)}
            className="min-h-10 rounded-sm border border-line px-3 text-[13px] hover:border-line-strong active:bg-surface-2"
          >
            Menu
          </button>
        </div>
      </header>
      {menuOpen && (
        <div id="mobile-nav" className="fixed inset-0 z-30 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          {/* Voile cliquable hors tabulation : le bouton « Fermer » visible ci-dessous et Échap couvrent le clavier. */}
          <button type="button" tabIndex={-1} aria-label="Fermer le menu" className="absolute inset-0 bg-black/60" onClick={closeMenu} />
          <div className="absolute inset-y-0 left-0 w-72 space-y-4 overflow-y-auto border-r border-line bg-surface p-4">
            <div className="flex items-start justify-between gap-2">
              {account}
              <Button variant="ghost" onClick={closeMenu}>
                Fermer
              </Button>
            </div>
            <NavLinks current={route} onNavigate={() => setMenuOpen(false)} />
          </div>
        </div>
      )}

      <main id="contenu" tabIndex={-1} className="min-w-0 px-4 py-5 outline-none lg:px-8 lg:py-6">
        {storageWarning && (
          <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-sm border border-transition/50 bg-transition/10 px-3 py-2 text-transition">
            <span>{storageWarning}</span>
            <button type="button" className="min-h-9 px-2 text-[12px] underline" onClick={dismissWarning}>
              Compris
            </button>
          </div>
        )}
        {route.name === 'box' && <BoxView onOpenSearch={openPalette} />}
        {route.name === 'char' && <CharacterView key={route.profileId} profileId={route.profileId} />}
        {route.name === 'drop' && <DropTesterView {...(route.profileId ? { initialTarget: route.profileId } : {})} />}
        {route.name === 'plan' && <PlannerView />}
        {route.name === 'data' && <DataView />}
      </main>
      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}
    </div>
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
