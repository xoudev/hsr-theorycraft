/**
 * Fiche personnage, en écran de télé (IPTV) : rien sous la ligne de flottaison.
 * Décision de l'écran : « que dois-je améliorer sur ce perso ? ».
 *  - À gauche, un panneau : identité, avancement, la phrase qui résume, les sets portés, le menu des
 *    sections et les actions ;
 *  - au centre, la section choisie : la vitrine (art en pied géant, 6 reliques autour) par défaut, sinon
 *    À faire, Détail des reliques, Build conseillé, Stats et traces (le panneau défile au focus).
 *  - La saisie d'une relique et les critères s'ouvrent dans un tiroir latéral (Échap / B pour fermer).
 * Manette et clavier : LT / RT ou Page préc. / suiv. = perso précédent / suivant (ordre alphabétique) ;
 * B / Échap = retour à la vitrine, puis à Mes personnages. Suppression d'une relique annulable.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CHAR_STAT_KEYS, CHAR_STAT_META, RELIC_SLOTS, SLOT_LABEL_FR, FLAT_TO_PERCENT, type CharStatKey, type RelicSlot, type SubstatKey } from '../../domain/stats';
import type { TraceKey } from '../../domain/types';
import { BOX, FRIBBELS_URL, PRYDWEN_BASE, ROLL_TABLE, characterArtUrl, coneArtUrl, coneIconUrl, getCharacter, getLightCone, profileDisplayName, setPieceIconUrl } from '../../data/gameData';
import { weightCoherenceWarnings } from '../../engine/buildResolver';
import { formatThreshold, traceLabel, type GapReport } from '../../engine/gapAnalysis';
import { effectiveWeights, scoreRelic, targetFromBuild } from '../../engine/relicScorer';
import { useAccount } from '../../store/AccountStore';
import { pushRecent, useUiPrefs } from '../../store/uiPrefs';
import { setName, useDerived } from '../../store/useDerived';
import { href } from '../router';
import { fmtStatValue, shortStat } from '../format';
import { useToast } from '../toast';
import { useTvBinding } from '../tv/TvInput';
import { BuildEditor } from '../components/BuildEditor';
import { Drawer } from '../components/media';
import { RelicForm, draftFromRelic, emptyDraft, relicFromDraft, type RelicDraft } from '../components/RelicForm';
import { RelicScoreView } from '../components/RelicScoreView';
import { RelicStage, equippedSets } from '../components/RelicStage';
import {
  Button,
  ConfidenceBadge,
  ElementIcon,
  Explain,
  GameImg,
  Label,
  Num,
  OriginTag,
  PRIORITY_META,
  PathIcon,
  Rail,
  RarityMark,
  STATUS_META,
  StatIcon,
  StatusLabel,
  VERDICT_TONE,
  VerdictTag,
  buttonClass,
  cx,
} from '../components/primitives';

const ROLE_LABEL = { MAIN_DPS: 'DPS principal', SUB_DPS: 'DPS secondaire', SUPPORT: 'Soutien', SUSTAIN: 'Survie (soin, bouclier)' } as const;
const TRACE_KEYS: TraceKey[] = ['basic', 'enhancedBasic', 'skill', 'ultimate', 'talent', 'memoSkill', 'memoTalent', 'elationSkill'];
/** Icône de stat du jeu pour chaque stat de personnage (pas d'icône officielle pour l'Allégresse). */
const CHAR_STAT_ICON: Partial<Record<CharStatKey, string>> = {
  hp: 'HPDelta',
  atk: 'AttackDelta',
  def: 'DefenceDelta',
  spd: 'SpeedDelta',
  critRate: 'CriticalChanceBase',
  critDmg: 'CriticalDamageBase',
  breakEffect: 'BreakDamageAddedRatioBase',
  effectHit: 'StatusProbabilityBase',
  effectRes: 'StatusResistanceBase',
  energyRegen: 'SPRatioBase',
  healBoost: 'HealRatioBase',
};

const SOURCE_LABEL = { mihomo: 'Importé de la vitrine', manual: 'Saisi à la main', import: 'Importé d’un fichier', demo: 'Données d’exemple (démo)' } as const;

type SectionId = 'showcase' | 'todo' | 'relics' | 'build' | 'stats';

/** Ordre de navigation précédent / suivant : alphabétique, comme le tri « Nom » de la box. */
const NAV_ORDER = [...BOX].sort((a, b) => profileDisplayName(a).localeCompare(profileDisplayName(b), 'fr')).map((p) => p.id);
const nameOf = (id: string) => {
  const p = BOX.find((b) => b.id === id);
  return p ? profileDisplayName(p) : id;
};

/** Une phrase qui résume l'état du perso, en langage courant. */
function statusSentence(report: GapReport): string {
  const n = report.todo.length;
  switch (report.status) {
    case 'NO_DATA':
      return 'Pas encore de données : importe ta vitrine ou saisis ses reliques depuis la vitrine.';
    case 'ALERT':
      return `${report.alerts.length} point${report.alerts.length > 1 ? 's' : ''} à corriger en priorité, ${n} action${n > 1 ? 's' : ''} au total.`;
    case 'VALIDATED':
      return 'Prêt : toutes les stats à atteindre sont remplies et les 6 reliques sont correctes.';
    default:
      return `Jouable, ${n} amélioration${n > 1 ? 's' : ''} possible${n > 1 ? 's' : ''}.`;
  }
}

export function CharacterView({ profileId }: { profileId: string }) {
  const { state, dispatch } = useAccount();
  const { buildById, reports } = useDerived();
  const { update } = useUiPrefs();
  const toast = useToast();
  const [section, setSection] = useState<SectionId>('showcase');
  const [editingBuild, setEditingBuild] = useState(false);
  const [editingSlot, setEditingSlot] = useState<RelicSlot | null>(null);
  const [draft, setDraft] = useState<RelicDraft | null>(null);

  useEffect(() => {
    update((p) => ({ recentProfiles: pushRecent(p.recentProfiles, profileId) }));
  }, [profileId, update]);

  const idx = NAV_ORDER.indexOf(profileId);
  const prevId = NAV_ORDER[(idx - 1 + NAV_ORDER.length) % NAV_ORDER.length] ?? profileId;
  const nextId = NAV_ORDER[(idx + 1) % NAV_ORDER.length] ?? profileId;
  /** Fiche d'un autre perso, ou Mes personnages avec null. */
  const goTo = useCallback((id: string | null) => {
    window.location.hash = id ? href({ name: 'char', profileId: id }) : href({ name: 'box' });
  }, []);
  // Commandes TV : perso voisin (LT / RT, Page préc. / suiv.) et retour (B / Échap), désactivées tiroir ouvert.
  const drawerOpen = editingSlot !== null || editingBuild;
  useTvBinding('itemPrev', drawerOpen ? null : { label: 'Perso précédent', run: () => goTo(prevId) });
  useTvBinding('itemNext', drawerOpen ? null : { label: 'Perso suivant', run: () => goTo(nextId) });
  useTvBinding(
    'back',
    drawerOpen
      ? { label: 'Fermer', run: () => (setEditingSlot(null), setEditingBuild(false)) }
      : section !== 'showcase'
        ? { label: 'Retour à la vitrine', run: () => setSection('showcase') }
        : { label: 'Retour à Mes personnages', run: () => goTo(null) },
  );

  const profile = BOX.find((p) => p.id === profileId);
  const c = getCharacter(profileId);
  const build = buildById.get(profileId);
  const report = reports.get(profileId);
  const ch = state.characters[profileId];
  const ticks = useMemo(() => {
    const t = state.settings.verdictThresholds;
    return [t.transition / 100, t.solid / 100, t.godRoll / 100];
  }, [state.settings.verdictThresholds]);
  if (!profile || !c || !build || !report) {
    return (
      <p>
        Personnage introuvable. <a href={href({ name: 'box' })} className="underline">Revenir à Mes personnages</a>
      </p>
    );
  }

  const name = profileDisplayName(profile);
  const activeOption = build.setOptions.find((o) => o.id === ch?.activeSetOption) ?? build.setOptions[0];
  const coherence = weightCoherenceWarnings(build, (s) => CHAR_STAT_META[s].substat);
  const pct = report.completion.overall;

  const openSlot = (slot: RelicSlot) => {
    const r = ch?.relics[slot];
    setDraft(r ? draftFromRelic(r) : emptyDraft(slot, slot === 'NECK' || slot === 'OBJECT' ? (activeOption?.planar[0] ?? '') : (activeOption?.cavern[0]?.anyOf[0] ?? '')));
    // La saisie s'ouvre dans un tiroir : la vitrine reste en place derrière, le focus y revient à la fermeture.
    setEditingSlot(slot);
  };
  const draftResult = draft ? relicFromDraft(draft) : null;
  const liveScore =
    draftResult?.relic && draftResult.errors.length === 0
      ? scoreRelic(draftResult.relic, targetFromBuild(build, draftResult.relic.setId, ch?.activeSetOption), ROLL_TABLE, state.settings.verdictThresholds)
      : null;

  const clearSlot = (slot: RelicSlot) => {
    const previous = ch?.relics[slot];
    dispatch({ type: 'setRelic', profileId, slot, relic: undefined });
    setEditingSlot(null);
    if (previous) {
      toast({ message: `Emplacement ${SLOT_LABEL_FR[slot]} de ${name} vidé.`, undo: () => dispatch({ type: 'setRelic', profileId, slot, relic: previous }) });
    }
  };
  const weights = (Object.entries(effectiveWeights(build.weights, [...build.negativeRules, ...(activeOption?.negativeRules ?? [])])) as [SubstatKey, number][])
    .filter(([, w]) => w > 0)
    .sort((a, b) => b[1] - a[1]);
  const topCone = build.lightCones[0];
  const relicCount = Object.keys(ch?.relics ?? {}).length;

  const todoCount = report.status === 'NO_DATA' ? null : report.todo.length;
  const SECTIONS: { id: SectionId; label: string; meta?: string }[] = [
    { id: 'showcase', label: 'Vitrine des reliques' },
    { id: 'todo', label: 'À faire', meta: todoCount === null ? undefined : String(todoCount) },
    { id: 'relics', label: 'Détail des reliques', meta: `${relicCount}/6` },
    { id: 'build', label: 'Build conseillé' },
    { id: 'stats', label: 'Stats et traces' },
  ];
  const currentLabel = SECTIONS.find((s) => s.id === section)?.label ?? '';
  const selectSection = (id: SectionId) => {
    setSection(id);
    // Hors mode TV, la section s'affiche sous le panneau : on y amène le regard.
    if (!window.matchMedia('(min-width: 64rem) and (min-height: 36rem)').matches) {
      requestAnimationFrame(() => document.getElementById('char-centre')?.scrollIntoView({ block: 'start' }));
    }
  };
  const worn = equippedSets(ch?.relics ?? {});
  const wornList = [...worn.cavern.map(([id, n]) => ({ id, n, slot: 'HEAD' as const })), ...worn.planar.map(([id, n]) => ({ id, n, slot: 'NECK' as const }))];

  // Blocs du panneau latéral.
  const identity = (
    <header>
      <h1 className="display text-[36px] leading-tight sm:text-[44px] tv:text-[clamp(30px,4.6vh,46px)]">{name}</h1>
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[14px] text-ink-muted">
        <RarityMark rarity={c.rarity} />
        <PathIcon path={c.path} withLabel />
        <ElementIcon element={c.element} withLabel />
        {build.role && <span>{ROLE_LABEL[build.role]}</span>}
      </p>
    </header>
  );
  const progress = (
    <div className="space-y-2.5 text-left">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <StatusLabel status={report.status} className="text-[15px]" />
        {pct !== null && (
          <span className="text-[14px] text-ink-muted">
            Avancement <Num className="font-semibold text-ink">{Math.round(pct * 100)} %</Num>
          </span>
        )}
      </div>
      {pct !== null && <Rail progress={pct} tone={STATUS_META[report.status].tone} label={`Avancement de ${name}`} />}
    </div>
  );
  const summary = <p className="text-[15px]">{statusSentence(report)}</p>;
  const howComputed = (
    <div>
      {pct !== null && (
        <Explain summary="Comment l’avancement est calculé">
          <p>
            C’est la moyenne de trois parts connues : les stats à atteindre (section À faire), la qualité des 6 reliques, et le niveau des traces importantes. Une pièce
            absente, avec la mauvaise stat principale ou hors des sets conseillés compte pour zéro.
          </p>
        </Explain>
      )}
    </div>
  );
  const actions = (
    <div className="flex flex-wrap gap-2.5">
      <a href={href({ name: 'drop', profileId })} className={buttonClass('primary')}>
        Tester une relique
      </a>
      <Button onClick={() => setEditingBuild(true)} aria-haspopup="dialog">
        Modifier les critères
      </Button>
    </div>
  );
  const wornSets = wornList.length > 0 && (
    <section aria-labelledby="worn-title">
      <h2 id="worn-title" className="text-[13px] text-ink-muted">
        Sets portés
      </h2>
      <ul className="mt-2 space-y-1.5 text-[14px]">
        {wornList.map((w) => (
          <li key={w.id} className="flex items-center gap-2.5">
            <GameImg src={setPieceIconUrl(w.id, w.slot)} width={28} height={28} className="shrink-0 rounded-md bg-surface-2" />
            <span className="min-w-0 flex-1 truncate" title={setName(w.id)}>
              {setName(w.id)}
            </span>
            <Num className="shrink-0 text-ink-muted">
              {w.n} pièce{w.n > 1 ? 's' : ''}
            </Num>
          </li>
        ))}
      </ul>
    </section>
  );
  // Menu des sections : remplace les onglets. Le marqueur de la section courante est une forme
  // (barre), un poids (gras) et une couleur, pas la couleur seule.
  const sectionMenu = (
    <nav aria-label={`Sections de la fiche de ${name}`}>
      <ul className="grid gap-0.5">
        {SECTIONS.map((s) => {
          const current = section === s.id;
          return (
            <li key={s.id}>
              <button
                type="button"
                aria-current={current ? 'true' : undefined}
                onClick={() => selectSection(s.id)}
                className={cx(
                  'flex min-h-11 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[15px] transition-colors hover:bg-surface-2 active:bg-surface-3',
                  current ? 'bg-surface-2 font-semibold text-ink' : 'text-ink-muted hover:text-ink',
                )}
              >
                <span aria-hidden className={cx('h-4 w-[3px] shrink-0 rounded-full', current ? 'bg-accent' : 'bg-transparent')} />
                <span className="flex-1">{s.label}</span>
                {s.meta && <Num className="text-[13px] font-normal text-ink-muted">{s.meta}</Num>}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
  const meta = (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-ink-muted">
      <ConfidenceBadge confidence={build.confidence} />
      {ch && (
        <span>
          {ch.source === 'demo' ? <span className="font-medium text-warn">Données d’exemple (démo)</span> : SOURCE_LABEL[ch.source]} · mis à jour le{' '}
          <Num>{new Date(ch.updatedAt).toLocaleDateString('fr-FR')}</Num>
        </span>
      )}
      {/* Liens externes : la flèche oblique signale l'ouverture d'un autre site (seul usage de flèche). */}
      <a className="inline-flex min-h-11 items-center gap-1 underline underline-offset-2 hover:text-ink" href={`${PRYDWEN_BASE}${encodeURIComponent(build.prydwenSlug)}`} target="_blank" rel="noopener noreferrer">
        Guide Prydwen <span aria-hidden>↗</span>
        <span className="sr-only"> (nouvel onglet)</span>
      </a>
      <a className="inline-flex min-h-11 items-center gap-1 underline underline-offset-2 hover:text-ink" href={FRIBBELS_URL} target="_blank" rel="noopener noreferrer">
        Optimiseur Fribbels <span aria-hidden>↗</span>
        <span className="sr-only"> (nouvel onglet)</span>
      </a>
    </div>
  );

  // Fil d'Ariane et persos voisins : en haut de la vitrine, ou au-dessus de la fiche classique.
  const crumbs = (
      <nav aria-label="Fil d’Ariane et personnages voisins" className="flex flex-wrap items-center justify-between gap-3 text-[14px]">
        {/* En mode TV le fil d'Ariane laisse la place : B / Échap et le menu du haut ramènent à Mes personnages. */}
        <ol className="flex items-center gap-2 text-ink-muted tv:hidden">
          <li>
            <a href={href({ name: 'box' })} className="flex min-h-11 items-center hover:text-ink hover:underline hover:underline-offset-2">
              Mes personnages
            </a>
          </li>
          <li aria-hidden className="text-ink-faint">
            /
          </li>
          <li aria-current="page" className="font-medium text-ink">
            {name}
          </li>
        </ol>
        <span className="-mx-3 flex items-center gap-1">
          <a
            href={href({ name: 'char', profileId: prevId })}
            className="flex min-h-11 items-center gap-1.5 rounded-md px-3 text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink"
            aria-label={`Personnage précédent : ${nameOf(prevId)}`}
            title="Raccourci : LT ou Page précédente"
          >
            <span aria-hidden>‹</span>
            <span className="hidden sm:inline">{nameOf(prevId)}</span>
          </a>
          <a
            href={href({ name: 'char', profileId: nextId })}
            className="flex min-h-11 items-center gap-1.5 rounded-md px-3 text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink"
            aria-label={`Personnage suivant : ${nameOf(nextId)}`}
            title="Raccourci : RT ou Page suivante"
          >
            <span className="hidden sm:inline">{nameOf(nextId)}</span>
            <span aria-hidden>›</span>
          </a>
        </span>
      </nav>
  );

  return (
    /* Écran de télé : panneau d'infos à gauche, scène au centre. La scène est toujours sombre (.stage),
       teintée par l'art du perso très flou ; le voile garantit le contraste (mesuré, voir DESIGN.md). */
    <div className="stage relative isolate -mx-4 -mt-8 overflow-hidden bg-bg px-4 pt-5 pb-12 text-ink sm:-mx-6 sm:px-6 tv:m-0 tv:grid tv:h-full tv:grid-cols-[minmax(300px,25rem)_minmax(0,1fr)] tv:p-0">
      <GameImg src={characterArtUrl(profileId)} width={376} height={512} className="absolute inset-0 -z-10 h-full w-full scale-125 object-cover opacity-35 blur-3xl" />
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-b from-bg/55 via-bg/65 to-bg/90" />

      <aside aria-label={`Fiche de ${name}`} className="tv-scroll min-w-0 space-y-5 tv:min-h-0 tv:overflow-y-auto tv:border-r tv:border-line tv:bg-bg/75 tv:px-6 tv:py-4 xl:tv:px-7">
        {/* Ordre : ce qui sert à décider et à naviguer d'abord (visible sans défiler à 720p), le détail ensuite. */}
        {crumbs}
        {identity}
        {progress}
        {summary}
        {sectionMenu}
        {actions}
        {wornSets}
        {howComputed}
        {/* Les alertes ne sont pas répétées ici : la phrase de statut les annonce, À faire les liste en tête. */}
        {coherence.length > 0 && (
          <div className="rounded-md border border-warn/40 px-3 py-2.5 text-[14px] text-warn">
            {coherence.map((w) => (
              <p key={w}>{w}</p>
            ))}
          </div>
        )}
        {meta}
      </aside>

      <div id="char-centre" className="relative mt-8 min-w-0 scroll-mt-4 tv:mt-0 tv:min-h-0">
        {section === 'showcase' ? (
          <RelicStage profileId={profileId} relics={ch?.relics ?? {}} scores={report.relicScores} activeSlot={editingSlot} onOpen={openSlot} />
        ) : (
          <section aria-label={currentLabel} className="tv-scroll tv:h-full tv:overflow-y-auto tv:px-8 tv:py-6 xl:tv:px-12">
        {section === 'todo' && (
          <>
            <div className="grid gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
              <section aria-labelledby="todo-title">
                <h2 id="todo-title" className="text-[18px] font-semibold">
                  Actions, de la plus urgente à la moins urgente
                </h2>
                {report.status === 'NO_DATA' ? (
                  <p className="mt-3 text-ink-muted">
                    Rien à proposer tant qu’on ne connaît pas ses reliques.{' '}
                    <a href={href({ name: 'data' })} className="underline underline-offset-2 hover:text-ink">
                      Importer ma vitrine
                    </a>{' '}
                    ou{' '}
                    <button type="button" className="underline underline-offset-2 hover:text-ink" onClick={() => setSection('showcase')}>
                      saisir ses reliques
                    </button>
                    .
                  </p>
                ) : report.todo.length === 0 ? (
                  <p className="mt-3 text-ok">Rien à faire : tous les critères connus sont remplis.</p>
                ) : (
                  <ol className="mt-3 divide-y divide-line border-y border-line">
                    {report.todo.map((t, i) => {
                      const pm = PRIORITY_META[t.priority];
                      const slot = t.slot;
                      return (
                        <li key={i} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3">
                          <span className={cx('w-20 shrink-0 text-[13px] font-medium', pm.cls)}>{pm.label}</span>
                          {/* Mobile : priorité + bouton sur une ligne, message en pleine largeur dessous
                              (trois colonnes écrasaient le texte à 390px). */}
                          <span className="order-last min-w-0 basis-full sm:order-none sm:basis-0 sm:flex-1">{t.message}</span>
                          {slot && (
                            <Button variant="ghost" className="-my-1 ml-auto sm:ml-0" onClick={() => openSlot(slot)}>
                              Modifier la pièce <span className="sr-only">{SLOT_LABEL_FR[slot]}</span>
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>

              <section aria-labelledby="thr-title">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 id="thr-title" className="text-[18px] font-semibold">
                    Stats à atteindre
                  </h2>
                  <OriginTag origin={build.thresholdOrigin} />
                </div>
                <p className="mt-1 text-[14px] text-ink-muted">Valeurs du panneau du perso en jeu, hors combat.</p>
                {report.thresholds.length === 0 ? (
                  <p className="mt-3 text-ink-muted">Aucune stat cible connue pour ce perso. Tu peux en ajouter avec « Modifier les critères ».</p>
                ) : (
                  <ul className="mt-4 space-y-4">
                    {report.thresholds.map((t, i) => {
                      const icon = CHAR_STAT_ICON[t.threshold.stat];
                      const tone = t.status === 'ok' ? 'text-ok' : t.status === 'fail' ? (t.threshold.blocking ? 'text-fail' : 'text-warn') : 'text-ink-muted';
                      return (
                        <li key={i}>
                          <div className="mb-1.5 flex items-baseline justify-between gap-3">
                            <span className="flex items-center gap-2">
                              {icon && <StatIcon stat={icon} size={16} />}
                              <Num className={tone}>{formatThreshold(t)}</Num>
                            </span>
                            <span className="text-right text-[13px] text-ink-faint">
                              {t.threshold.note ?? (t.threshold.blocking ? 'indispensable' : '')}
                              {t.status === 'unknown' && ' (valeur actuelle inconnue)'}
                            </span>
                          </div>
                          <Rail progress={t.progress} tone={t.status === 'ok' ? 'ok' : t.status === 'fail' ? (t.threshold.blocking ? 'fail' : 'warn') : 'neutral'} label={formatThreshold(t)} />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          </>
        )}

        {section === 'relics' && (
          <>
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
              <p className="max-w-2xl text-ink-muted">Choisis une pièce pour la saisir ou la modifier. La qualité mesure la part des améliorations tombées sur les sous-stats utiles à ce perso.</p>
              <Explain summary="Lire la jauge de qualité">
                <p>Les trois graduations sont les seuils Provisoire, Bonne et Excellente (réglables dans Import et réglages).</p>
                <p>Pour une pièce pas encore montée au niveau 15, la qualité est une projection de ce qu’elle peut devenir.</p>
              </Explain>
            </div>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {RELIC_SLOTS.map((slot) => {
                const r = ch?.relics[slot];
                const s = report.relicScores[slot];
                const editing = editingSlot === slot;
                return (
                  <li key={slot}>
                    <article className={cx('flex h-full flex-col rounded-lg border bg-surface p-4', editing ? 'border-accent' : 'border-line')}>
                      <div className="flex items-start gap-3">
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-surface-2">
                          {r ? (
                            <GameImg src={setPieceIconUrl(r.setId, slot)} width={44} height={44} alt="" fallback={<span className="text-[11px] text-ink-faint">{SLOT_LABEL_FR[slot]}</span>} />
                          ) : (
                            <span aria-hidden className="text-[20px] text-ink-faint">
                              +
                            </span>
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="font-semibold">{SLOT_LABEL_FR[slot]}</h3>
                            {s && <VerdictTag verdict={s.verdict} />}
                          </div>
                          {r ? (
                            <>
                              <p className="truncate text-[13px] text-ink-muted" title={setName(r.setId)}>
                                {setName(r.setId)}
                              </p>
                              <p className="flex items-center gap-1.5 text-[14px]">
                                <StatIcon stat={r.main} size={15} />
                                {shortStat(r.main)} <Num className="text-ink-faint">niv. {r.level}</Num>
                              </p>
                            </>
                          ) : (
                            <p className="text-[13px] text-ink-faint">Aucune pièce saisie.</p>
                          )}
                        </div>
                      </div>
                      {r && s && (
                        <>
                          <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px] text-ink-muted">
                            {r.subs.map((x) => (
                              <li key={x.stat} className="flex items-center gap-1.5">
                                <StatIcon stat={x.stat} size={13} />
                                <span>{shortStat(x.stat)}</span>
                                <Num className="ml-auto text-ink">{fmtStatValue(x.stat, x.value)}</Num>
                              </li>
                            ))}
                          </ul>
                          <div className="mt-3">
                            <p className="mb-1.5 flex items-baseline justify-between text-[13px]">
                              <span className="text-ink-faint">{s.basis === 'projected' ? 'Qualité (projetée au niv. 15)' : 'Qualité'}</span>
                              <Num>{s.basisPerfection.toFixed(0)} %</Num>
                            </p>
                            <Rail progress={s.basisPerfection / 100} tone={VERDICT_TONE[s.verdict]} ticks={ticks} label={`Qualité ${SLOT_LABEL_FR[slot]}`} />
                            {s.negativeHits.length > 0 && <p className="mt-1.5 text-[13px] text-fail">Contient une stat à éviter pour ce perso.</p>}
                          </div>
                        </>
                      )}
                      <div className="mt-auto pt-3">
                        <Button className="-ml-2" variant="ghost" onClick={() => openSlot(slot)} aria-haspopup="dialog" data-tv-autofocus={slot === 'HEAD' || undefined}>
                          {r ? 'Modifier' : 'Saisir la pièce'} <span className="sr-only">{SLOT_LABEL_FR[slot]}</span>
                        </Button>
                      </div>
                    </article>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {section === 'build' && (
          <>
            <div className="grid gap-10 lg:grid-cols-2">
              <div className="space-y-8">
                <section aria-labelledby="sets-title">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 id="sets-title" className="text-[18px] font-semibold">
                      Sets de reliques
                    </h2>
                    <OriginTag origin={build.setOrigin} />
                  </div>
                  {build.setOptions.length > 0 ? (
                    <div className="mt-3 space-y-3">
                      {build.setOptions.length > 1 && (
                        <div>
                          <Label htmlFor="set-opt">Variante suivie</Label>
                          <select
                            id="set-opt"
                            className="field w-full"
                            value={activeOption?.id ?? ''}
                            onChange={(e) => dispatch({ type: 'patchCharacter', profileId, patch: { activeSetOption: e.target.value } })}
                          >
                            {build.setOptions.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      {activeOption && (
                        <ul className="space-y-2.5">
                          {activeOption.cavern.map((cv, i) => (
                            <li key={i} className="flex items-center gap-3">
                              <span className="flex -space-x-2">
                                {cv.anyOf.slice(0, 3).map((id) => (
                                  <GameImg key={id} src={setPieceIconUrl(id, 'BODY')} width={34} height={34} className="rounded-md bg-surface-2" />
                                ))}
                              </span>
                              <span>
                                <Num className="font-medium">{cv.count} pièces</Num> <span className="text-ink-muted">{cv.anyOf.map(setName).join(' ou ')}</span>
                              </span>
                            </li>
                          ))}
                          {activeOption.planar.length > 0 && (
                            <li className="flex items-center gap-3">
                              <span className="flex -space-x-2">
                                {activeOption.planar.slice(0, 3).map((id) => (
                                  <GameImg key={id} src={setPieceIconUrl(id, 'NECK')} width={34} height={34} className="rounded-md bg-surface-2" />
                                ))}
                              </span>
                              <span>
                                <Num className="font-medium">Orbe et corde</Num> <span className="text-ink-muted">{activeOption.planar.map(setName).join(' ou ')}</span>
                              </span>
                            </li>
                          )}
                          {activeOption.note && <li className="text-[14px] text-warn">{activeOption.note}</li>}
                        </ul>
                      )}
                      {report.setCheck && (
                        <p className={cx('text-[14px]', report.setCheck.satisfied ? 'text-ok' : 'text-warn')}>
                          {report.setCheck.satisfied
                            ? 'Tes reliques actuelles activent bien ces bonus de set.'
                            : `Il manque : ${report.setCheck.missing.map((m) => `${m.count} pièce${m.count > 1 ? 's' : ''} ${m.setIds.map(setName).join(' ou ')}`).join(' ; ')}.`}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="mt-3 text-ink-muted">
                      Aucun set vérifié pour ce perso : seule l’estimation communautaire des sous-stats est connue. Tu peux choisir les sets toi-même avec « Modifier les critères ».
                    </p>
                  )}
                </section>

                <section aria-labelledby="main-title">
                  <h2 id="main-title" className="text-[18px] font-semibold">
                    Stat principale conseillée
                  </h2>
                  <table className="mt-3 w-full text-[14px]">
                    <tbody>
                      {(['BODY', 'FOOT', 'NECK', 'OBJECT'] as const).map((s) => (
                        <tr key={s} className="border-t border-line">
                          <th scope="row" className="py-2.5 pr-4 text-left font-normal text-ink-muted">
                            {SLOT_LABEL_FR[s]}
                          </th>
                          <td className="py-2.5">
                            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              {build.mainStats[s].stats.length === 0 ? (
                                <span className="text-ink-faint">non renseigné</span>
                              ) : (
                                build.mainStats[s].stats.map((m) => (
                                  <span key={m} className="inline-flex items-center gap-1.5">
                                    <StatIcon stat={m} size={14} />
                                    {shortStat(m)}
                                  </span>
                                ))
                              )}
                            </span>
                          </td>
                          <td className="py-2.5 text-right">
                            <OriginTag origin={build.mainStats[s].origin} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>

                <section aria-labelledby="w-title">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 id="w-title" className="text-[18px] font-semibold">
                      Sous-stats utiles
                    </h2>
                    <OriginTag origin={build.weightOrigin} />
                  </div>
                  <p className="mt-1 text-[14px] text-ink-muted">Plus la barre est longue, plus la sous-stat compte pour ce perso.</p>
                  {weights.length === 0 ? (
                    <p className="mt-3 text-ink-faint">Aucune.</p>
                  ) : (
                    <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
                      {weights.map(([k, w]) => (
                        <li key={k} className="flex items-center gap-2 text-[14px]">
                          <StatIcon stat={k} size={14} />
                          <span className="w-16 shrink-0 text-ink-muted">
                            {shortStat(k)}
                            {FLAT_TO_PERCENT[k] ? '*' : ''}
                          </span>
                          <span className="h-1.5 flex-1 rounded-full bg-surface-3">
                            <span className="block h-1.5 rounded-full bg-ink-muted" style={{ width: `${w * 100}%` }} />
                          </span>
                          <Num className="w-9 text-right text-ink-muted">{Math.round(w * 100) / 100}</Num>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-2 text-[13px] text-ink-faint">* Valeur fixe (sans %) : compte pour 40 % de sa version en pourcentage.</p>
                </section>

                {build.notes.length > 0 && (
                  <Explain summary="Notes sur ce build">
                    <ul className="space-y-1">
                      {build.notes.map((n) => (
                        <li key={n}>{n}</li>
                      ))}
                    </ul>
                  </Explain>
                )}
              </div>

              <div className="space-y-8">
                <section aria-labelledby="lc-title">
                  <h2 id="lc-title" className="text-[18px] font-semibold">
                    Cônes de lumière, du meilleur au plus accessible
                  </h2>
                  {build.lightCones.length === 0 ? (
                    <p className="mt-3 text-ink-muted">Aucun cône vérifié pour ce perso.</p>
                  ) : (
                    <div className="mt-4 flex gap-5">
                      {topCone && (
                        <GameImg
                          src={coneArtUrl(topCone.id)}
                          width={348}
                          height={408}
                          alt={`Art du cône ${getLightCone(topCone.id)?.name ?? ''}`}
                          className="h-auto w-28 shrink-0 self-start rounded-md sm:w-32"
                          fallback={<GameImg src={coneIconUrl(topCone.id)} width={96} height={96} />}
                        />
                      )}
                      <ol className="min-w-0 flex-1 space-y-2.5 text-[14px]">
                        {build.lightCones.map((l) => {
                          const equipped = ch?.lightCone?.id === l.id;
                          return (
                            <li key={l.id} className="flex items-center gap-3">
                              <GameImg src={coneIconUrl(l.id)} width={34} height={34} className="shrink-0 rounded-md bg-surface-2" />
                              <span className="min-w-0">
                                <span className="font-medium">{getLightCone(l.id)?.name ?? l.id}</span>
                                {l.superimposition && <Num className="text-ink-faint"> S{l.superimposition}</Num>}
                                {l.note && <span className="block text-[13px] text-ink-faint">{l.note}</span>}
                                {equipped && <span className="block text-[13px] font-medium text-ok">Équipé actuellement</span>}
                              </span>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  )}
                  {ch?.lightCone && !build.lightCones.some((l) => l.id === ch.lightCone?.id) && (
                    <p className="mt-3 text-[14px] text-ink-muted">
                      Équipé actuellement : {getLightCone(ch.lightCone.id)?.name ?? ch.lightCone.id} <Num>S{ch.lightCone.superimposition}</Num>
                    </p>
                  )}
                </section>

                <section aria-labelledby="tr-title">
                  <h2 id="tr-title" className="text-[18px] font-semibold">
                    Traces à monter en priorité
                  </h2>
                  {build.traces.length === 0 ? (
                    <p className="mt-3 text-ink-muted">Aucun ordre vérifié pour ce perso.</p>
                  ) : (
                    <ol className="mt-3 divide-y divide-line border-y border-line text-[14px]">
                      {build.traces.map((t) => (
                        <li key={t.trace} className="flex items-baseline justify-between gap-3 py-2.5">
                          <span>
                            <Num className="mr-2 text-ink-faint">{t.rank}.</Num>
                            {traceLabel(t.trace)}
                          </span>
                          <span className="text-right text-ink-muted">
                            {t.keepLow ? 'laisser au niveau 1' : t.target !== undefined ? <Num>niveau {t.target}{t.targetMax ? ` à ${t.targetMax}` : ''}</Num> : ''}
                            {ch?.traces[t.trace] !== undefined && <Num className="block text-[13px] text-ink-faint">actuel : {ch.traces[t.trace]}</Num>}
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              </div>
            </div>
          </>
        )}

        {section === 'stats' && <StatsAndTraces key={`${profileId}-${ch?.updatedAt ?? ''}`} profileId={profileId} />}
          </section>
        )}
      </div>

      {/* Saisie d'une pièce : tiroir latéral, la vitrine reste visible derrière. */}
      {editingSlot && draft && (
        <Drawer title={`${ch?.relics[editingSlot] ? 'Modifier' : 'Saisir'} : ${SLOT_LABEL_FR[editingSlot]}`} onClose={() => setEditingSlot(null)}>
          <div className="grid gap-8 lg:grid-cols-2">
            <div>
              <RelicForm draft={draft} onChange={setDraft} lockSlot />
              {draftResult && draftResult.errors.length > 0 && (
                <ul role="alert" className="mt-3 space-y-0.5 text-[13px] text-fail">
                  {draftResult.errors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              )}
              <div className="mt-5 flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  disabled={!draftResult?.relic || draftResult.errors.length > 0}
                  onClick={() => {
                    if (!draftResult?.relic) return;
                    const previous = ch?.relics[editingSlot];
                    const slot = editingSlot;
                    dispatch({ type: 'setRelic', profileId, slot, relic: draftResult.relic });
                    setEditingSlot(null);
                    toast({
                      message: `Emplacement ${SLOT_LABEL_FR[slot]} enregistré.`,
                      tone: 'success',
                      undo: () => dispatch({ type: 'setRelic', profileId, slot, relic: previous }),
                    });
                  }}
                >
                  Enregistrer la pièce
                </Button>
                <Button onClick={() => setEditingSlot(null)}>Annuler</Button>
                {ch?.relics[editingSlot] && (
                  <Button variant="danger" onClick={() => clearSlot(editingSlot)}>
                    Retirer la pièce
                  </Button>
                )}
              </div>
            </div>
            <div>
              {liveScore ? (
                <RelicScoreView score={liveScore} />
              ) : (
                <p className="text-ink-muted">Le verdict s’affiche ici dès que la pièce est complète : set, stat principale, niveau et sous-stats.</p>
              )}
            </div>
          </div>
        </Drawer>
      )}

      {editingBuild && (
        <Drawer title="Critères de ce personnage" onClose={() => setEditingBuild(false)}>
          <p className="mb-5 text-[14px] text-ink-muted">Tes modifications remplacent le build conseillé pour ce perso uniquement. Tu peux revenir au build d’origine à tout moment.</p>
          <BuildEditor build={build} onClose={() => setEditingBuild(false)} />
        </Drawer>
      )}
    </div>
  );
}

function StatsAndTraces({ profileId }: { profileId: string }) {
  const { state, dispatch } = useAccount();
  const ch = state.characters[profileId];
  const patchStat = (k: (typeof CHAR_STAT_KEYS)[number], raw: string) => {
    const stats = { ...(ch?.stats ?? {}) };
    const v = Number(raw.replace(',', '.'));
    if (raw.trim() === '' || !Number.isFinite(v) || v < 0) delete stats[k];
    else stats[k] = Math.min(v, 1_000_000);
    dispatch({ type: 'patchCharacter', profileId, patch: { stats } });
  };
  const patchTrace = (k: TraceKey, raw: string) => {
    const traces = { ...(ch?.traces ?? {}) };
    const v = Math.trunc(Number(raw));
    if (raw.trim() === '' || !Number.isFinite(v)) delete traces[k];
    else traces[k] = Math.min(15, Math.max(0, v));
    dispatch({ type: 'patchCharacter', profileId, patch: { traces } });
  };
  return (
    <div className="space-y-10">
      <section aria-labelledby="st-title">
        <h2 id="st-title" className="text-[18px] font-semibold">
          Stats du personnage
        </h2>
        <p className="mt-1 max-w-2xl text-[14px] text-ink-muted">
          Recopie les valeurs du panneau du perso en jeu (hors combat). L’import de vitrine les remplit tout seul ; ce que tu saisis ici reste prioritaire jusqu’au prochain
          import. Chaque valeur est enregistrée quand tu quittes le champ.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {CHAR_STAT_KEYS.map((k) => (
            <div key={k}>
              <Label htmlFor={`st-${k}`}>
                <span className="inline-flex items-center gap-1.5">
                  {CHAR_STAT_ICON[k] && <StatIcon stat={CHAR_STAT_ICON[k]} size={13} />}
                  {CHAR_STAT_META[k].label}
                  {CHAR_STAT_META[k].percent ? ' (%)' : ''}
                </span>
              </Label>
              <input id={`st-${k}`} inputMode="decimal" className="field num w-full" defaultValue={ch?.stats[k] ?? ''} onBlur={(e) => patchStat(k, e.target.value)} />
            </div>
          ))}
        </div>
      </section>
      <section aria-labelledby="tl-title">
        <h2 id="tl-title" className="text-[18px] font-semibold">
          Niveaux des traces
        </h2>
        <p className="mt-1 text-[14px] text-ink-muted">De 1 à 15. Laisse vide si le perso n’a pas cette trace.</p>
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {TRACE_KEYS.map((k) => (
            <div key={k}>
              <Label htmlFor={`tr-${k}`}>{traceLabel(k)}</Label>
              <input id={`tr-${k}`} inputMode="numeric" className="field num w-full" defaultValue={ch?.traces[k] ?? ''} onBlur={(e) => patchTrace(k, e.target.value)} />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
