import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import type { Confidence, DataOrigin } from '../../domain/types';
import type { Verdict } from '../../engine/relicScorer';
import type { CharacterStatus } from '../../engine/gapAnalysis';
import { BOX, getCharacter, iconUrl, profileDisplayName } from '../../data/gameData';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

export function Num({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx('num', className)}>{children}</span>;
}

// ------------------------------------------------------------ Badges de confiance / statut
const CONF: Record<Confidence, { label: string; cls: string; title: string }> = {
  VERIFIED: { label: 'VÉRIFIÉ 4.7', cls: 'border-valid/40 text-valid', title: 'Build présent dans verified-builds.ts (spec vérifiée Meta 4.7).' },
  COMMUNITY: {
    label: 'POIDS COMMUNAUTÉ',
    cls: 'border-line-strong text-ink-muted',
    title: 'Poids issus de StarRailScore. Sets et cônes non fournis : à confirmer ou personnaliser.',
  },
  CUSTOM: { label: 'CUSTOM', cls: 'border-accent/50 text-accent', title: 'Critères modifiés dans l\'interface (localStorage).' },
};
export function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  const c = CONF[confidence];
  return (
    <span title={c.title} className={cx('inline-flex items-center rounded-sm border px-1.5 py-0.5 text-[11px] font-medium tracking-wide', c.cls)}>
      {c.label}
    </span>
  );
}

const ORIGIN_LABEL: Record<DataOrigin, string> = {
  'verified-4.7': 'vérifié 4.7',
  starrailscore: 'StarRailScore',
  'fribbels-import': 'import Fribbels',
  custom: 'custom',
  none: 'non fourni',
};
export function OriginTag({ origin }: { origin: DataOrigin }) {
  return <span className={cx('text-[11px]', origin === 'none' ? 'text-transition' : 'text-ink-faint')}>source : {ORIGIN_LABEL[origin]}</span>;
}

export const VERDICT_META: Record<Verdict, { label: string; text: string; bg: string; border: string }> = {
  GARBAGE: { label: 'GARBAGE', text: 'text-garbage', bg: 'bg-garbage/10', border: 'border-garbage/40' },
  TRANSITION: { label: 'TRANSITION', text: 'text-transition', bg: 'bg-transition/10', border: 'border-transition/40' },
  SOLID: { label: 'SOLIDE', text: 'text-valid', bg: 'bg-valid/10', border: 'border-valid/40' },
  GOD_ROLL: { label: 'GOD ROLL', text: 'text-godroll', bg: 'bg-godroll/10', border: 'border-godroll/40' },
};
export function VerdictTag({ verdict }: { verdict: Verdict }) {
  const m = VERDICT_META[verdict];
  return <span className={cx('inline-flex rounded-sm border px-1.5 py-0.5 text-[11px] font-semibold', m.text, m.bg, m.border)}>{m.label}</span>;
}

export const STATUS_META: Record<CharacterStatus, { label: string; cls: string }> = {
  NO_DATA: { label: 'Non renseigné', cls: 'text-ink-faint' },
  ALERT: { label: 'Alerte', cls: 'text-garbage' },
  IN_PROGRESS: { label: 'En cours', cls: 'text-transition' },
  VALIDATED: { label: 'Validé', cls: 'text-valid' },
};

// ------------------------------------------------------------ Barre de progression
export function Bar({ progress, tone, label }: { progress: number; tone: 'ok' | 'fail' | 'neutral'; label?: string }) {
  const color = tone === 'ok' ? 'bg-valid' : tone === 'fail' ? 'bg-transition' : 'bg-ink-faint';
  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-sm bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={cx('h-full', color)} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function PercentBar({ value }: { value: number | null }) {
  if (value === null) return <span className="text-ink-faint">—</span>;
  const tone = value >= 0.85 ? 'ok' : value >= 0.5 ? 'neutral' : 'fail';
  return (
    <div className="flex items-center gap-2">
      <div className="w-20">
        <Bar progress={value} tone={tone} label="Complétion" />
      </div>
      <Num className="w-10 text-right text-ink-muted">{Math.round(value * 100)}%</Num>
    </div>
  );
}

// ------------------------------------------------------------ Conteneurs
export function Panel({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-md border border-line bg-surface', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <h2 className="text-[13px] font-semibold text-ink">{title}</h2>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
const BTN: Record<BtnVariant, string> = {
  primary: 'bg-accent text-bg font-semibold hover:bg-accent/90',
  secondary: 'border border-line bg-surface-2 hover:border-line-strong',
  ghost: 'text-ink-muted hover:text-ink hover:bg-surface-2',
  danger: 'border border-garbage/40 text-garbage hover:bg-garbage/10',
};
export function Button({ variant = 'secondary', className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant }) {
  return (
    <button
      type="button"
      {...rest}
      className={cx('inline-flex min-h-8 items-center gap-1.5 rounded-sm px-3 text-[13px] disabled:cursor-not-allowed disabled:opacity-50', BTN[variant], className)}
    />
  );
}

export function Label({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-[11px] font-medium text-ink-muted">
      {children}
    </label>
  );
}

// ------------------------------------------------------------ Portrait
export function CharIcon({ profileId, size = 32 }: { profileId: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const c = getCharacter(profileId);
  const profile = BOX.find((p) => p.id === profileId);
  const name = profile ? profileDisplayName(profile) : profileId;
  if (!c || failed) {
    return (
      <span
        aria-hidden
        className="inline-flex shrink-0 items-center justify-center rounded-sm bg-surface-2 text-[11px] font-semibold text-ink-muted"
        style={{ width: size, height: size }}
      >
        {name.slice(0, 2)}
      </span>
    );
  }
  return (
    <img
      src={iconUrl(c.icon)}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="shrink-0 rounded-sm bg-surface-2"
    />
  );
}

export function RarityMark({ rarity }: { rarity: number }) {
  return <span className={cx('text-[11px] font-semibold', rarity === 5 ? 'text-accent' : 'text-[#a78bfa]')}>{rarity}★</span>;
}

/** État vide : cause + action unique. */
export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="rounded-md border border-dashed border-line-strong px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-ink-muted">{body}</p>
      {action && <div className="mt-4 flex justify-center gap-2">{action}</div>}
    </div>
  );
}
