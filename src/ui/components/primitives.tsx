import { useCallback, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react';
import type { Confidence, DataOrigin } from '../../domain/types';
import type { Verdict } from '../../engine/relicScorer';
import type { CharacterStatus } from '../../engine/gapAnalysis';
import type { ElementId, PathId } from '../../data/generatedSchema';
import {
  BOX,
  characterArtUrl,
  elementColor,
  elementIconUrl,
  getCharacter,
  iconUrl,
  labels,
  pathIconUrl,
  profileDisplayName,
  statIconUrl,
} from '../../data/gameData';
import { useReducedMotion } from '../hooks';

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
  CUSTOM: { label: 'CUSTOM', cls: 'border-accent/50 text-accent', title: "Critères modifiés dans l'interface (localStorage)." },
};
/** Badge de provenance : exigé par la spec (couche 3), c'est une vraie information, pas une décoration. */
export function ConfidenceBadge({ confidence, className }: { confidence: Confidence; className?: string }) {
  const c = CONF[confidence];
  return (
    <span title={c.title} className={cx('inline-flex items-center rounded-sm border bg-bg/70 px-1.5 py-0.5 text-[11px] font-medium', c.cls, className)}>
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
  GARBAGE: { label: 'GARBAGE', text: 'text-garbage-ink', bg: 'bg-garbage/10', border: 'border-garbage/40' },
  TRANSITION: { label: 'TRANSITION', text: 'text-transition', bg: 'bg-transition/10', border: 'border-transition/40' },
  SOLID: { label: 'SOLIDE', text: 'text-valid', bg: 'bg-valid/10', border: 'border-valid/40' },
  GOD_ROLL: { label: 'GOD ROLL', text: 'text-godroll-ink', bg: 'bg-godroll/10', border: 'border-godroll/40' },
};
export function VerdictTag({ verdict }: { verdict: Verdict }) {
  const m = VERDICT_META[verdict];
  return <span className={cx('inline-flex rounded-sm border px-1.5 py-0.5 text-[11px] font-semibold', m.text, m.bg, m.border)}>{m.label}</span>;
}

export const VERDICT_TONE: Record<Verdict, 'fail' | 'warn' | 'ok' | 'godroll'> = { GARBAGE: 'fail', TRANSITION: 'warn', SOLID: 'ok', GOD_ROLL: 'godroll' };

export const STATUS_META: Record<CharacterStatus, { label: string; cls: string; fill: string; hex: string }> = {
  NO_DATA: { label: 'Non renseigné', cls: 'text-ink-faint', fill: 'bg-ink-faint', hex: '#8a93a6' },
  ALERT: { label: 'Alerte', cls: 'text-garbage-ink', fill: 'bg-garbage', hex: '#ef4444' },
  IN_PROGRESS: { label: 'En cours', cls: 'text-transition', fill: 'bg-transition', hex: '#f59e0b' },
  VALIDATED: { label: 'Validé', cls: 'text-valid', fill: 'bg-valid', hex: '#10b981' },
};

// ------------------------------------------------------------ Rail gradué (motif d'identité)
export type RailTone = 'ok' | 'fail' | 'warn' | 'neutral' | 'accent' | 'godroll';
/**
 * Jauge horizontale avec graduations : le motif du logo appliqué aux données.
 * `ticks` en fraction (0..1) : les jauges de perfection reçoivent les seuils de verdict.
 */
export function Rail({ progress, tone, label, ticks = [], className }: { progress: number; tone: RailTone; label: string; ticks?: readonly number[]; className?: string }) {
  const fill = { ok: 'bg-valid', fail: 'bg-garbage', warn: 'bg-transition', neutral: 'bg-ink-faint', accent: 'bg-accent', godroll: 'bg-godroll' }[tone];
  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  return (
    <div className={cx('rail', className)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={cx('rail-fill', fill)} style={{ width: `${pct}%` }} />
      {ticks.map((t) => (
        <span key={t} aria-hidden className="rail-tick" style={{ left: `${t * 100}%` }} />
      ))}
    </div>
  );
}

/** Ancienne barre simple, conservée comme alias du rail. */
export function Bar({ progress, tone, label }: { progress: number; tone: 'ok' | 'fail' | 'neutral'; label?: string }) {
  return <Rail progress={progress} tone={tone === 'fail' ? 'warn' : tone} label={label ?? 'Progression'} />;
}

export function PercentBar({ value, width = 'w-20' }: { value: number | null; width?: string }) {
  if (value === null) return <span className="text-[12px] text-ink-faint">aucune donnée</span>;
  const tone = value >= 0.85 ? 'ok' : value >= 0.5 ? 'neutral' : 'warn';
  return (
    <div className="flex items-center gap-2">
      <div className={width}>
        <Rail progress={value} tone={tone} label="Complétion" />
      </div>
      <Num className="w-10 text-right text-ink-muted">{Math.round(value * 100)}%</Num>
    </div>
  );
}

// ------------------------------------------------------------ Conteneurs
export function Panel({
  title,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cx('rounded-md border border-line bg-surface', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <h2 className="text-[16px] font-semibold text-ink">{title}</h2>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cx('p-4', bodyClassName)}>{children}</div>
    </section>
  );
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
const BTN: Record<BtnVariant, string> = {
  primary: 'bg-accent text-bg font-semibold hover:bg-[#e0c084] active:bg-[#c29d58]',
  secondary: 'border border-line bg-surface-2 hover:border-line-strong hover:bg-surface-3 active:bg-surface',
  ghost: 'text-ink-muted hover:text-ink hover:bg-surface-2 active:bg-surface-3',
  danger: 'border border-garbage/40 text-garbage-ink hover:bg-garbage/10 active:bg-garbage/20',
};
export function Button({ variant = 'secondary', className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant }) {
  return (
    <button
      type="button"
      {...rest}
      className={cx('inline-flex min-h-9 items-center justify-center gap-1.5 rounded-sm px-3 text-[13px] disabled:opacity-50', BTN[variant], className)}
    />
  );
}

export function Label({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-[12px] font-medium text-ink-muted">
      {children}
    </label>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="num rounded-sm border border-line-strong bg-surface-2 px-1 text-[11px] text-ink-muted">{children}</kbd>;
}

// ------------------------------------------------------------ Images du jeu
/**
 * <img> du jeu : dimensions intrinsèques toujours fournies (pas de saut de mise en page),
 * lazy par défaut, `priority` pour l'image principale d'un écran. En cas d'échec (CDN bloqué,
 * asset absent), on affiche `fallback` au lieu d'une image cassée.
 */
export function GameImg({
  src,
  width,
  height,
  alt = '',
  className,
  style,
  priority = false,
  fallback = null,
}: {
  src: string | undefined;
  width: number;
  height: number;
  alt?: string;
  className?: string;
  style?: CSSProperties;
  priority?: boolean;
  fallback?: ReactNode;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (!src || failedSrc === src) return <>{fallback}</>;
  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
      referrerPolicy="no-referrer"
      draggable={false}
      onError={() => setFailedSrc(src)}
      className={className}
      style={style}
    />
  );
}

export function PathIcon({ path, size = 16, withLabel = false }: { path: PathId; size?: number; withLabel?: boolean }) {
  const name = labels.paths[path] ?? path;
  return (
    <span className="inline-flex items-center gap-1" title={name}>
      <GameImg src={pathIconUrl(path)} width={size} height={size} alt={withLabel ? '' : name} className="shrink-0 opacity-90" fallback={withLabel ? null : <span className="text-[10px] leading-none text-ink-muted">{name.slice(0, 3)}</span>} />
      {withLabel && <span>{name}</span>}
    </span>
  );
}

export function ElementIcon({ element, size = 16, withLabel = false }: { element: ElementId; size?: number; withLabel?: boolean }) {
  const name = labels.elements[element]?.name ?? element;
  return (
    <span className="inline-flex items-center gap-1" title={name}>
      <GameImg src={elementIconUrl(element)} width={size} height={size} alt={withLabel ? '' : name} className="shrink-0" fallback={withLabel ? null : <span className="text-[10px] leading-none text-ink-muted">{name.slice(0, 3)}</span>} />
      {withLabel && <span>{name}</span>}
    </span>
  );
}

/** Icône de stat officielle (properties.json) : illustrative, le libellé reste toujours affiché à côté. */
export function StatIcon({ stat, size = 16, className }: { stat: string; size?: number; className?: string }) {
  return <GameImg src={statIconUrl(stat)} width={size} height={size} className={cx('inline-block shrink-0 opacity-80', className)} />;
}

export function initialsOf(profileId: string): string {
  const profile = BOX.find((p) => p.id === profileId);
  return (profile ? profileDisplayName(profile) : profileId).slice(0, 2);
}

/** Icône carrée du personnage avec repli sur les initiales. */
export function CharIcon({ profileId, size = 32, className }: { profileId: string; size?: number; className?: string }) {
  const c = getCharacter(profileId);
  const fallback = (
    <span
      aria-hidden
      className={cx('inline-flex shrink-0 items-center justify-center rounded-sm bg-surface-2 font-display text-[12px] font-semibold text-ink-muted', className)}
      style={{ width: size, height: size }}
    >
      {initialsOf(profileId)}
    </span>
  );
  return (
    <GameImg
      src={c ? iconUrl(c.icon) : undefined}
      width={size}
      height={size}
      className={cx('shrink-0 rounded-sm bg-surface-2 object-cover', className)}
      fallback={fallback}
    />
  );
}

export function RarityMark({ rarity }: { rarity: number }) {
  return <span className={cx('num text-[12px] font-semibold', rarity === 5 ? 'text-r5' : 'text-r4')}>{rarity}★</span>;
}

/** État vide : cause + action unique. */
export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="rounded-md border border-dashed border-line-strong px-6 py-10 text-center">
      <p className="font-display text-[18px] font-semibold">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-ink-muted">{body}</p>
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

// ------------------------------------------------------------ Carte 3D (CSS)
/**
 * Inclinaison 3D suivant le pointeur. Raison : donner de la profondeur aux arts détourés
 * (fond teinté, art, plaque de nom sur 3 plans) comme l'écran Personnages du jeu.
 * Coupée sous prefers-reduced-motion et sur pointeur tactile (pas de survol).
 */
export function TiltCard({ children, className, max = 8 }: { children: ReactNode; className?: string; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  const reduced = useReducedMotion();

  const onMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (reduced || e.pointerType !== 'mouse') return;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        el.style.setProperty('--ry', `${(x * max * 2).toFixed(2)}deg`);
        el.style.setProperty('--rx', `${(-y * max * 2).toFixed(2)}deg`);
        el.style.setProperty('--mx', x.toFixed(3));
        el.style.setProperty('--my', y.toFixed(3));
        el.dataset.active = 'true';
      });
    },
    [max, reduced],
  );
  const onLeave = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    cancelAnimationFrame(frame.current);
    for (const v of ['--rx', '--ry', '--mx', '--my']) el.style.removeProperty(v);
    el.dataset.active = 'false';
  }, []);

  return (
    <div ref={ref} className={cx('tilt', className)} onPointerMove={onMove} onPointerLeave={onLeave} data-active="false">
      <div className="tilt-inner h-full">{children}</div>
    </div>
  );
}

/**
 * Art détouré d'un perso sur fond teinté par son élément (couleur officielle elements.json).
 * Le dégradé radial identifie l'élément d'un coup d'œil : c'est une information, pas un décor.
 */
export function CharArt({
  profileId,
  width,
  height,
  priority = false,
  className,
  layered = false,
}: {
  profileId: string;
  width: number;
  height: number;
  priority?: boolean;
  className?: string;
  layered?: boolean;
}) {
  const c = getCharacter(profileId);
  const color = c ? elementColor(c.element) : '#9aa2b5';
  return (
    <div className={cx('relative overflow-hidden', className)}>
      <div
        aria-hidden
        className={cx('absolute inset-0', layered && 'tilt-layer-bg')}
        style={{ background: `radial-gradient(120% 75% at 50% 100%, ${color}3d 0%, ${color}12 50%, transparent 78%), var(--color-surface-2)` }}
      />
      <div className={cx('absolute inset-0', layered && 'tilt-layer-art')}>
        <GameImg
          src={characterArtUrl(profileId)}
          width={width}
          height={height}
          priority={priority}
          className="h-full w-full object-cover object-top"
          fallback={
            <span aria-hidden className="flex h-full w-full items-center justify-center font-display text-[40px] font-bold text-ink-faint">
              {initialsOf(profileId)}
            </span>
          }
        />
      </div>
    </div>
  );
}
