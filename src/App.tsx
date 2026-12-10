import { useEffect, useRef, useState } from 'react';
import { AccountProvider, useAccount } from './store/AccountStore';
import { href, useRoute, type Route } from './ui/router';
import { ACCOUNT } from './data/box';
import { BoxView } from './ui/views/BoxView';
import { CharacterView } from './ui/views/CharacterView';
import { DropTesterView } from './ui/views/DropTesterView';
import { PlannerView } from './ui/views/PlannerView';
import { DataView } from './ui/views/DataView';
import { cx } from './ui/components/primitives';

const NAV: { group: string; items: { route: Route; label: string; match: Route['name'][] }[] }[] = [
  {
    group: 'Compte',
    items: [{ route: { name: 'box' }, label: 'Ma Box', match: ['box', 'char'] }],
  },
  {
    group: 'Outils',
    items: [
      { route: { name: 'drop' }, label: 'Testeur de drop', match: ['drop'] },
      { route: { name: 'plan' }, label: 'Équipes & Farm', match: ['plan'] },
    ],
  },
  {
    group: 'Données',
    items: [{ route: { name: 'data' }, label: 'Import, export & réglages', match: ['data'] }],
  },
];

function NavLinks({ current, onNavigate }: { current: Route; onNavigate?: () => void }) {
  return (
    <nav aria-label="Navigation principale" className="space-y-5">
      {NAV.map((g) => (
        <div key={g.group}>
          <p className="mb-1 px-2 text-[11px] font-medium text-ink-faint">{g.group}</p>
          <ul className="space-y-0.5">
            {g.items.map((it) => {
              const active = it.match.includes(current.name);
              return (
                <li key={it.label}>
                  <a
                    href={href(it.route)}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={cx(
                      'flex min-h-9 items-center rounded-sm border-l-2 px-2 text-[13px]',
                      active ? 'border-accent bg-surface-2 font-semibold text-ink' : 'border-transparent text-ink-muted hover:bg-surface-2 hover:text-ink',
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
    </nav>
  );
}

function Shell() {
  const route = useRoute();
  const { storageWarning, dismissWarning } = useAccount();
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route]);

  const brand = (
    <div className="px-2">
      <p className="text-[13px] font-semibold">HSR Theorycraft</p>
      <p className="num text-[11px] text-ink-faint">
        {ACCOUNT.nickname} · UID {ACCOUNT.uid}
      </p>
    </div>
  );

  return (
    <div className="min-h-full lg:grid lg:grid-cols-[220px_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col gap-6 border-r border-line bg-surface px-3 py-4 lg:flex">
        {brand}
        <NavLinks current={route} />
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-surface px-3 py-2 lg:hidden">
        {brand}
        <button
          ref={triggerRef}
          type="button"
          aria-expanded={menuOpen}
          aria-controls="mobile-nav"
          onClick={() => setMenuOpen((o) => !o)}
          className="min-h-10 rounded-sm border border-line px-3 text-[13px]"
        >
          Menu
        </button>
      </header>
      {menuOpen && (
        <div id="mobile-nav" className="fixed inset-0 z-30 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <button type="button" aria-label="Fermer le menu" className="absolute inset-0 bg-black/60" onClick={() => setMenuOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-64 border-r border-line bg-surface p-4">
            <NavLinks current={route} onNavigate={() => setMenuOpen(false)} />
          </div>
        </div>
      )}

      <main className="min-w-0 px-4 py-5 lg:px-8 lg:py-6">
        {storageWarning && (
          <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-sm border border-transition/50 bg-transition/10 px-3 py-2 text-transition">
            <span>{storageWarning}</span>
            <button type="button" className="text-[12px] underline" onClick={dismissWarning}>
              Compris
            </button>
          </div>
        )}
        {route.name === 'box' && <BoxView />}
        {route.name === 'char' && <CharacterView key={route.profileId} profileId={route.profileId} />}
        {route.name === 'drop' && <DropTesterView {...(route.profileId ? { initialTarget: route.profileId } : {})} />}
        {route.name === 'plan' && <PlannerView />}
        {route.name === 'data' && <DataView />}
      </main>
    </div>
  );
}

export function App() {
  return (
    <AccountProvider>
      <Shell />
    </AccountProvider>
  );
}
