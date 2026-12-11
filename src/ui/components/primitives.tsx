/**
 * Primitives d'interface v3 : neutres, lisibles, mêmes composants sur les deux thèmes.
 * Les libellés sont en langage courant (« À corriger », « Bonne ») ; le vocabulaire technique
 * (perfection, rolls pondérés) reste disponible dans les détails dépliables, jamais en premier.
 */
import { useId, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import type { Confidence, DataOrigin } from '../../domain/types';
import type { Verdict } from '../../engine/relicScorer';
import type { CharacterStatus } from '../../engine/gapAnalysis';
import type { ElementId, PathId } from '../../data/generatedSchema';
import { BOX, characterArtUrl, elementColor, elementIconUrl, getCharacter, iconUrl, labels, pathIconUrl, profileDisplayName, statIconUrl } from '../../data/gameData';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

/**
 * Séparateur de texte (« Corps ∙ Actrice des songes étoilés »). Overpass dessine le point médian U+00B7
 * avec une chasse nulle : il se collait au mot suivant (« Corps ·Actrice »). Le point opérateur U+2219 a le
 * même dessin et une vraie chasse dans Overpass (mesuré dans le navigateur : 0 px contre 7 px à 28 px).
 */
export const DOT = '∙';
export const SEP = ` ${DOT} `;

export function Num({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx('num', className)}>{children}</span>;
}

// ------------------------------------------------------------ Provenance du build
const CONF: Record<Confidence, { label: string; title: string }> = {
  VERIFIED: { label: 'Build vérifié 4.7', title: 'Sets, cônes et paliers transcrits de la spec vérifiée (méta 4.7).' },
  COMMUNITY: { label: 'Estimation communautaire', title: 'Seuls les poids de StarRailScore sont connus : sets et cônes non fournis. Tu peux les définir toi-même.' },
  CUSTOM: { label: 'Critères personnalisés', title: 'Tu as modifié les critères de ce perso (enregistré sur cet appareil).' },
};
/** Provenance du build : une vraie information (couche de données), affichée en texte discret. */
export function ConfidenceBadge({ confidence, className }: { confidence: Confidence; className?: string }) {
  const c = CONF[confidence];
  return (
    <span title={c.title} className={cx('inline-flex items-center gap-1.5 text-[13px] text-ink-muted', className)}>
      {/* Critères personnalisés : encre pleine (« les tiens »), pas le rouge Express, réservé à la position et au choix. */}
      <span aria-hidden className={cx('h-2 w-2 rounded-[1px]', confidence === 'VERIFIED' ? 'bg-ok' : confidence === 'CUSTOM' ? 'bg-ink' : 'bg-ink-faint')} />
      {c.label}
    </span>
  );
}

const ORIGIN_LABEL: Record<DataOrigin, string> = {
  'verified-4.7': 'build vérifié 4.7',
  starrailscore: 'StarRailScore',
  'fribbels-import': 'import Fribbels',
  'fribbels-sets': 'optimiseur Fribbels',
  custom: 'tes critères',
  none: 'non fourni',
};
export function OriginTag({ origin }: { origin: DataOrigin }) {
  return <span className={cx('text-[12px]', origin === 'none' ? 'text-warn' : 'text-ink-faint')}>Source : {ORIGIN_LABEL[origin]}</span>;
}

// ------------------------------------------------------------ Verdicts et statuts (langage courant)
export const VERDICT_META: Record<Verdict, { label: string; text: string; fill: string; help: string }> = {
  GARBAGE: { label: 'À recycler', text: 'text-fail', fill: 'bg-fail', help: 'Trop peu de stats utiles : sers-t’en comme matériau.' },
  TRANSITION: { label: 'Provisoire', text: 'text-warn', fill: 'bg-warn', help: 'Utilisable en attendant mieux.' },
  SOLID: { label: 'Bonne', text: 'text-ok', fill: 'bg-ok', help: 'Une pièce à garder.' },
  GOD_ROLL: { label: 'Excellente', text: 'text-best', fill: 'bg-best', help: 'Très rare : presque toutes les améliorations sur les bonnes stats.' },
};
export function VerdictTag({ verdict, className }: { verdict: Verdict; className?: string }) {
  const m = VERDICT_META[verdict];
  return (
    <span className={cx('inline-flex items-center gap-1.5 text-[13px] font-semibold', m.text, className)}>
      <span aria-hidden className={cx('h-2 w-2 rounded-[1px]', m.fill)} />
      {m.label}
    </span>
  );
}
export const VERDICT_TONE: Record<Verdict, RailTone> = { GARBAGE: 'fail', TRANSITION: 'warn', SOLID: 'ok', GOD_ROLL: 'best' };

export const STATUS_META: Record<CharacterStatus, { label: string; cls: string; fill: string; tone: RailTone }> = {
  NO_DATA: { label: 'Pas encore importé', cls: 'text-ink-faint', fill: 'bg-ink-faint', tone: 'neutral' },
  ALERT: { label: 'À corriger', cls: 'text-fail', fill: 'bg-fail', tone: 'fail' },
  IN_PROGRESS: { label: 'À améliorer', cls: 'text-warn', fill: 'bg-warn', tone: 'warn' },
  VALIDATED: { label: 'Prêt', cls: 'text-ok', fill: 'bg-ok', tone: 'ok' },
};
/** Urgence d'une action (P1..P5 du moteur) en mots, plutôt qu'en codes. */
export const PRIORITY_META: Record<1 | 2 | 3 | 4 | 5, { label: string; cls: string }> = {
  1: { label: 'Urgent', cls: 'text-fail' },
  2: { label: 'Important', cls: 'text-warn' },
  3: { label: 'Conseillé', cls: 'text-ink-muted' },
  4: { label: 'Bonus', cls: 'text-ink-faint' },
  5: { label: 'Plus tard', cls: 'text-ink-faint' },
};

/**
 * `large` : taille « 10 pieds » des bandeaux de télé (text-meta) au lieu de la taille de liste.
 * Marqueur carré, comme un feu de signalisation lu de face : la couleur double le mot, jamais seule.
 */
export function StatusLabel({ status, className, large = false }: { status: CharacterStatus; className?: string; large?: boolean }) {
  const m = STATUS_META[status];
  return (
    <span className={cx('inline-flex items-center font-semibold', large ? 'gap-2 text-meta' : 'gap-1.5 text-[13px]', m.cls, className)}>
      <span aria-hidden className={cx('shrink-0 rounded-[1px]', large ? 'h-2.5 w-2.5' : 'h-2 w-2', m.fill)} />
      {m.label}
    </span>
  );
}

// ------------------------------------------------------------ Rail gradué (motif d'identité)
export type RailTone = 'ok' | 'fail' | 'warn' | 'neutral' | 'accent' | 'best';
const RAIL_FILL: Record<RailTone, string> = { ok: 'bg-ok', fail: 'bg-fail', warn: 'bg-warn', neutral: 'bg-ink-faint', accent: 'bg-accent', best: 'bg-best' };
/**
 * Jauge horizontale avec graduations : le motif du logo appliqué aux données.
 * `ticks` en fraction (0..1) : les jauges de qualité reçoivent les seuils de verdict.
 */
export function Rail({ progress, tone, label, ticks = [], className }: { progress: number; tone: RailTone; label: string; ticks?: readonly number[]; className?: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  return (
    <div className={cx('rail', className)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={cx('rail-fill', RAIL_FILL[tone])} style={{ width: `${pct}%` }} />
      {ticks.map((t) => (
        <span key={t} aria-hidden className="rail-tick" style={{ left: `${t * 100}%` }} />
      ))}
    </div>
  );
}

// ------------------------------------------------------------ Conteneurs
/** Bloc de contenu : titre de panneau (condensée) + phrase d'explication facultative. Pas d'ombre : la bordure suffit à séparer. */
export function Panel({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
  id,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
}) {
  const headingId = useId();
  return (
    // tabIndex -1 avec un id : un menu de sections peut y amener le focus clavier (pas dans l'ordre de tabulation).
    <section id={id} tabIndex={id ? -1 : undefined} aria-labelledby={title ? headingId : undefined} className={cx('scroll-mt-24 rounded-lg border border-line bg-surface', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
          <div className="min-w-0">
            {title && (
              <h2 id={headingId} className="display text-[1.75rem] text-ink uppercase tv:text-[clamp(1.75rem,3.6vh,2.5rem)]">
                {title}
              </h2>
            )}
            {description && <p className="mt-0.5 max-w-prose text-[14px] text-ink-muted tv:mt-1 tv:text-meta">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cx('p-5', bodyClassName)}>{children}</div>
    </section>
  );
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
/*
 * Boutons de signalétique : angles presque droits. Le principal est rouge Express plein (l'accent de l'app,
 * réservé à l'action principale d'un écran) ; le secondaire, un filet épais sans fond.
 */
const BTN: Record<BtnVariant, string> = {
  primary: 'bg-primary font-bold text-on-primary hover:brightness-110 active:brightness-95',
  secondary: 'border-2 border-line-strong font-semibold text-ink hover:border-ink-faint hover:bg-surface-2 active:bg-surface-3',
  ghost: 'font-semibold text-ink-muted hover:bg-surface-2 hover:text-ink active:bg-surface-3',
  danger: 'border-2 border-fail/50 font-semibold text-fail hover:bg-fail/10 active:bg-fail/15',
};
export function buttonClass(variant: BtnVariant = 'secondary', className?: string): string {
  // Mode TV : boutons plus grands (lecture à distance), sans toucher à la mise en page mobile.
  return cx('inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-[14px] transition-colors disabled:opacity-45 tv:min-h-12 tv:px-5 tv:text-[1.0625rem]', BTN[variant], className);
}
export function Button({ variant = 'secondary', className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant }) {
  return <button type="button" {...rest} className={buttonClass(variant, className)} />;
}

export function Label({ children, htmlFor, hint }: { children: ReactNode; htmlFor?: string; hint?: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-medium text-ink tv:text-[0.9375rem]">
      {children}
      {hint && <span className="ml-1 font-normal text-ink-faint">{hint}</span>}
    </label>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="num rounded-[4px] border border-line-strong bg-surface px-1.5 text-[11px] font-medium text-ink-muted">{children}</kbd>;
}

/** Explication repliée : le détail technique reste accessible sans encombrer l'écran (divulgation progressive). */
export function Explain({ summary, children, className }: { summary: string; children: ReactNode; className?: string }) {
  return (
    <details className={cx('group text-[13px] text-ink-muted', className)}>
      <summary className="inline-flex min-h-11 items-center gap-1.5 rounded-sm font-medium text-ink-muted hover:text-ink">
        <span aria-hidden className="inline-block transition-transform group-open:rotate-90">›</span>
        {summary}
      </summary>
      <div className="mt-1 max-w-prose space-y-1.5 pl-4">{children}</div>
    </details>
  );
}

/** Onglets ARIA (tablist) : flèches gauche/droite, Début/Fin ; un seul onglet dans l'ordre de tabulation. */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  idPrefix,
}: {
  tabs: readonly { id: T; label: string; count?: number }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  idPrefix: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    const t = tabs[next];
    if (!t) return;
    onChange(t.id);
    refs.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t, i) => {
        const selected = t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="tab"
            type="button"
            id={`${idPrefix}-tab-${t.id}`}
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel-${t.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKey(e, i)}
            // Trait or sous l'onglet actif : marque l'état courant (doublé par la graisse, pas la couleur seule).
            className={cx(
              '-mb-px flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-[14px] whitespace-nowrap transition-colors',
              selected ? 'border-accent font-semibold text-ink' : 'border-transparent text-ink-muted hover:text-ink',
            )}
          >
            {t.label}
            {t.count !== undefined && t.count > 0 && <Num className="rounded-full bg-surface-2 px-1.5 text-[12px] text-ink-muted">{t.count}</Num>}
          </button>
        );
      })}
    </div>
  );
}
export function TabPanel({ idPrefix, id, children }: { idPrefix: string; id: string; children: ReactNode }) {
  return (
    <div role="tabpanel" id={`${idPrefix}-panel-${id}`} aria-labelledby={`${idPrefix}-tab-${id}`} tabIndex={0} className="pt-6 outline-none focus-visible:outline-2">
      {children}
    </div>
  );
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
  reveal = false,
}: {
  src: string | undefined;
  width: number;
  height: number;
  alt?: string;
  className?: string;
  style?: CSSProperties;
  priority?: boolean;
  fallback?: ReactNode;
  /** Grande image d'art : floue au départ, mise au point une fois chargée (classe `.img-reveal`, v5). */
  reveal?: boolean;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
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
      onLoad={reveal ? () => setLoadedSrc(src) : undefined}
      // Image déjà en cache : `load` a pu partir avant l'abonnement, on regarde `complete` au montage.
      ref={reveal ? (img) => void (img?.complete && img.naturalWidth > 0 && setLoadedSrc(src)) : undefined}
      className={reveal ? cx('img-reveal', loadedSrc === src && 'is-loaded', className) : className}
      style={style}
    />
  );
}

/*
 * Icônes de Voie et de stat : glyphes BLANCS dans les fichiers du jeu. La classe `glyph` les passe en
 * encre sombre sur le thème clair (filtre défini par thème dans index.css). Les icônes d'élément sont
 * déjà colorées par le jeu : elles restent telles quelles.
 */
export function PathIcon({ path, size = 16, withLabel = false }: { path: PathId; size?: number; withLabel?: boolean }) {
  const name = labels.paths[path] ?? path;
  return (
    <span className="inline-flex items-center gap-1.5" title={name}>
      <GameImg
        src={pathIconUrl(path)}
        width={size}
        height={size}
        alt={withLabel ? '' : name}
        className="glyph shrink-0"
        fallback={withLabel ? null : <span className="text-[11px] text-ink-faint">{name.slice(0, 3)}</span>}
      />
      {withLabel && <span>{name}</span>}
    </span>
  );
}

export function ElementIcon({ element, size = 16, withLabel = false }: { element: ElementId; size?: number; withLabel?: boolean }) {
  const name = labels.elements[element]?.name ?? element;
  return (
    <span className="inline-flex items-center gap-1.5" title={name}>
      <GameImg
        src={elementIconUrl(element)}
        width={size}
        height={size}
        alt={withLabel ? '' : name}
        className="shrink-0"
        fallback={withLabel ? null : <span className="text-[11px] text-ink-faint">{name.slice(0, 3)}</span>}
      />
      {withLabel && <span>{name}</span>}
    </span>
  );
}

/** Icône de stat officielle : illustrative, le libellé reste toujours affiché à côté. */
export function StatIcon({ stat, size = 14, className }: { stat: string; size?: number; className?: string }) {
  return <GameImg src={statIconUrl(stat)} width={size} height={size} className={cx('glyph inline-block shrink-0', className)} />;
}

export function initialsOf(profileId: string): string {
  const profile = BOX.find((p) => p.id === profileId);
  return (profile ? profileDisplayName(profile) : profileId).slice(0, 2);
}

/** Portrait carré du personnage avec repli sur les initiales. */
export function CharIcon({ profileId, size = 32, className }: { profileId: string; size?: number; className?: string }) {
  const c = getCharacter(profileId);
  const fallback = (
    <span
      aria-hidden
      className={cx('inline-flex shrink-0 items-center justify-center rounded-md bg-surface-2 text-[12px] font-semibold text-ink-muted', className)}
      style={{ width: size, height: size }}
    >
      {initialsOf(profileId)}
    </span>
  );
  return (
    <GameImg src={c ? iconUrl(c.icon) : undefined} width={size} height={size} className={cx('shrink-0 rounded-md bg-surface-2 object-cover', className)} fallback={fallback} />
  );
}

export function RarityMark({ rarity, className, large = false }: { rarity: number; className?: string; large?: boolean }) {
  return (
    <span className={cx('num font-bold', large ? 'text-meta' : 'text-[13px]', rarity === 5 ? 'text-r5' : 'text-r4', className)} title={`${rarity} étoiles`}>
      {rarity}★
    </span>
  );
}

/** État vide : cause + action. Ressemble à une invitation, pas à une erreur. */
export function EmptyState({ title, body, action, className }: { title: string; body: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cx('rounded-lg border-2 border-dashed border-line-strong px-6 py-10 text-center', className)}>
      <p className="display text-[1.75rem] uppercase">{title}</p>
      <div className="mx-auto mt-1.5 max-w-md text-ink-muted">{body}</div>
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

/**
 * Art détouré d'un perso sur un fond à peine teinté par son élément (couleur officielle elements.json) :
 * l'élément se lit d'un coup d'œil, sans aplat coloré qui concurrencerait l'art.
 */
export function CharArt({ profileId, width, height, priority = false, className }: { profileId: string; width: number; height: number; priority?: boolean; className?: string }) {
  const c = getCharacter(profileId);
  const color = c ? elementColor(c.element) : '#9a9aa3';
  return (
    <div className={cx('relative overflow-hidden bg-surface-2', className)}>
      <div aria-hidden className="absolute inset-0" style={{ background: `radial-gradient(110% 70% at 50% 100%, ${color}33 0%, ${color}0f 55%, transparent 80%)` }} />
      <GameImg
        src={characterArtUrl(profileId)}
        width={width}
        height={height}
        priority={priority}
        reveal
        className="relative h-full w-full object-cover object-top"
        fallback={
          <span aria-hidden className="display relative flex h-full w-full items-center justify-center text-[44px] text-ink-faint">
            {initialsOf(profileId)}
          </span>
        }
      />
    </div>
  );
}
