/**
 * Fiche personnage v4, en page de détail de télé (Google TV) : rien sous la ligne de flottaison.
 * Décision de l'écran : « que dois-je améliorer sur ce perso ? ».
 *  - au centre, l'art en pied du perso, en grand ;
 *  - à gauche, sur un voile : identité, nom en très grand, la phrase qui résume, trois chiffres clés
 *    (avancement, actions, reliques), les sets portés, puis les boutons « pilule » (sections, critères, test) ;
 *  - à droite, les six reliques en colonne : valider en ouvre la saisie dans un panneau.
 *  - Les sections (À faire, Build conseillé, Détail des reliques, Stats et traces) s'ouvrent en panneau
 *    par-dessus la page ; B / Échap y revient.
 * Manette et clavier : LT / RT ou Page préc. / suiv. = perso précédent / suivant (ordre alphabétique) ;
 * B / Échap = fermer le panneau ouvert, sinon retour à Mes personnages. Suppression d'une relique annulable.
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
import { Drawer, Portrait } from '../components/media';
import { RelicForm, draftFromRelic, emptyDraft, relicFromDraft, type RelicDraft } from '../components/RelicForm';
import { RelicScoreView } from '../components/RelicScoreView';
import { RelicColumn, equippedSets } from '../components/RelicStage';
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
  StatIcon,
  StatusLabel,
  VERDICT_TONE,
  VerdictTag,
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

type SectionId = 'todo' | 'relics' | 'build' | 'stats';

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
  const [section, setSection] = useState<SectionId | null>(null);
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
  const drawerOpen = editingSlot !== null || editingBuild || section !== null;
  useTvBinding('itemPrev', drawerOpen ? null : { label: 'Perso précédent', run: () => goTo(prevId) });
  useTvBinding('itemNext', drawerOpen ? null : { label: 'Perso suivant', run: () => goTo(nextId) });
  useTvBinding(
    'back',
    drawerOpen
      ? {
          label: 'Fermer',
          run: () => {
            // Le panneau du dessus d'abord : saisie d'une pièce (ouverte depuis une section), puis la section.
            if (editingSlot !== null) setEditingSlot(null);
            else if (editingBuild) setEditingBuild(false);
            else setSection(null);
          },
        }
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
    { id: 'todo', label: 'À faire', meta: todoCount === null ? undefined : String(todoCount) },
    { id: 'build', label: 'Build conseillé' },
    { id: 'relics', label: 'Détail des reliques', meta: `${relicCount}/6` },
    { id: 'stats', label: 'Stats et traces' },
  ];
  const currentLabel = SECTIONS.find((s) => s.id === section)?.label ?? '';
  const worn = equippedSets(ch?.relics ?? {});
  const wornList = [...worn.cavern, ...worn.planar];
  /** Boutons « pilule » des pages de détail de télé : translucides, pleins (couleur inverse) quand ils ont le focus. */
  const pill =
    'tv-pill inline-flex min-h-12 items-center gap-2.5 rounded-full bg-surface-3/85 px-6 text-meta font-medium text-ink transition-colors hover:bg-surface-3 active:bg-surface-2';

  const meta = (
    <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-ink-muted">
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

  // Retour et persos voisins : discrets, en haut à gauche ; à la manette, B, LT et RT font la même chose.
  const crumbs = (
    <nav aria-label="Retour et personnages voisins" className="flex flex-wrap items-center gap-x-2 text-[15px] tv:col-start-1 tv:row-start-1">
      <a href={href({ name: 'box' })} className="-ml-3 flex min-h-11 items-center gap-2 rounded-md px-3 text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink">
        <span aria-hidden>‹</span> Mes personnages
      </a>
      <span aria-hidden className="text-ink-faint">
        ·
      </span>
      <a
        href={href({ name: 'char', profileId: prevId })}
        className="flex min-h-11 items-center rounded-md px-3 text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink"
        aria-label={`Personnage précédent : ${nameOf(prevId)}`}
        title="Raccourci : LT ou Page précédente"
      >
        Précédent
      </a>
      <a
        href={href({ name: 'char', profileId: nextId })}
        className="flex min-h-11 items-center rounded-md px-3 text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink"
        aria-label={`Personnage suivant : ${nameOf(nextId)}`}
        title="Raccourci : RT ou Page suivante"
      >
        Suivant
      </a>
    </nav>
  );

  return (
    /* Page de détail de télé : l'art en pied au centre de l'écran, le texte à gauche sur un voile, les six
       reliques en colonne à droite. Toujours sombre (.stage) ; les voiles garantissent le contraste (mesuré). */
    <div className="stage relative isolate flex min-h-full flex-col overflow-hidden bg-bg px-5 pt-3 pb-10 text-ink sm:px-8 tv:grid tv:h-full tv:grid-cols-[minmax(0,38%)_minmax(0,1fr)_minmax(17rem,23%)] tv:grid-rows-[auto_minmax(0,1fr)] tv:gap-x-[2vw] tv:px-[4vw] tv:py-[4vh]">
      {/* Ambiance : l'art très flou teinte l'écran aux couleurs du perso. Décoratif. */}
      <GameImg src={characterArtUrl(profileId)} width={376} height={512} className="absolute inset-0 -z-20 h-full w-full scale-125 object-cover opacity-15 blur-3xl tv:opacity-30" />
      {crumbs}
      <Portrait
        profileId={profileId}
        priority
        className="relative -z-10 mx-auto mt-2 aspect-square w-full max-w-[520px] tv:absolute tv:inset-y-[-2%] tv:left-[24%] tv:right-[14%] tv:mx-0 tv:mt-0 tv:aspect-auto tv:w-auto tv:max-w-none"
      />
      <div aria-hidden className="absolute inset-y-0 left-0 -z-10 hidden w-[60%] bg-gradient-to-r from-bg from-40% via-bg/80 via-65% to-transparent tv:block" />
      <div aria-hidden className="absolute inset-y-0 right-0 -z-10 hidden w-[36%] bg-gradient-to-l from-bg from-35% via-bg/70 via-60% to-transparent tv:block" />

      <div className="tv-scroll mt-4 min-w-0 tv:col-start-1 tv:row-start-2 tv:mt-0 tv:flex tv:min-h-0 tv:flex-col tv:overflow-y-auto tv:py-2">
        <div className="tv:my-auto">
          <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-meta text-ink-muted">
            <RarityMark rarity={c.rarity} large />
            <ElementIcon element={c.element} size={22} withLabel />
            <PathIcon path={c.path} size={22} withLabel />
            {build.role && <span>{ROLE_LABEL[build.role]}</span>}
          </p>
          <h1 className="display mt-2 text-hero [text-wrap:balance]">{name}</h1>
          <p className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-lead">
            <StatusLabel status={report.status} large />
            <span>{statusSentence(report)}</span>
          </p>

          {report.status !== 'NO_DATA' && (
            <dl className="mt-6 flex flex-wrap gap-x-[clamp(1.5rem,3vw,3.5rem)] gap-y-3">
              <div>
                <dt className="text-meta text-ink-muted">Avancement</dt>
                <dd className="num text-title font-semibold">{pct === null ? '?' : `${Math.round(pct * 100)} %`}</dd>
              </div>
              <div>
                <dt className="text-meta text-ink-muted">Actions</dt>
                <dd className="num text-title font-semibold">{todoCount}</dd>
              </div>
              <div>
                <dt className="text-meta text-ink-muted">Reliques</dt>
                <dd className="num text-title font-semibold">{relicCount}/6</dd>
              </div>
            </dl>
          )}
          {wornList.length > 0 && (
            <p className="mt-4 text-meta text-ink-muted">
              Sets portés :{' '}
              {wornList.map(([id, n], i) => (
                <span key={id}>
                  {i > 0 && ' · '}
                  <span className="text-ink">{setName(id)}</span> <Num>({n})</Num>
                </span>
              ))}
            </p>
          )}

          <div className="mt-7 flex flex-wrap gap-3">
            {SECTIONS.map((s, i) => (
              <button key={s.id} type="button" aria-haspopup="dialog" data-tv-autofocus={i === 0 || undefined} onClick={() => setSection(s.id)} className={pill}>
                {s.label}
                {s.meta && <Num className="text-ink-muted">{s.meta}</Num>}
              </button>
            ))}
            <button type="button" aria-haspopup="dialog" onClick={() => setEditingBuild(true)} className={pill}>
              Modifier les critères
            </button>
            <a href={href({ name: 'drop', profileId })} className={pill}>
              Tester une relique
            </a>
          </div>
          {coherence.length > 0 && (
            <div className="mt-5 max-w-[40rem] text-[15px] text-warn">
              {coherence.map((w) => (
                <p key={w}>{w}</p>
              ))}
            </div>
          )}
        </div>
      </div>

      <RelicColumn relics={ch?.relics ?? {}} scores={report.relicScores} activeSlot={editingSlot} onOpen={openSlot} />

      {/* Sections : un panneau par-dessus la page de détail (B / Échap pour revenir). */}
      {section && (
        <Drawer size="lg" title={`${currentLabel} : ${name}`} onClose={() => setSection(null)}>
        {section === 'build' && meta}
        {section === 'todo' && pct !== null && (
          <Explain summary="Comment l’avancement est calculé" className="mb-6">
            <p>
              C’est la moyenne de trois parts connues : les stats à atteindre, la qualité des 6 reliques, et le niveau des traces importantes. Une pièce absente, avec la
              mauvaise stat principale ou hors des sets conseillés compte pour zéro.
            </p>
          </Explain>
        )}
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
                    <button type="button" className="underline underline-offset-2 hover:text-ink" onClick={() => setSection(null)}>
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
                <p>Les trois graduations sont les seuils Provisoire, Bonne et Excellente (réglables dans Réglages).</p>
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
        </Drawer>
      )}

      {/* Saisie d'une pièce : tiroir latéral, la vitrine reste visible derrière. */}
      {editingSlot && draft && (
        <Drawer title={`${ch?.relics[editingSlot] ? 'Modifier' : 'Saisir'} : ${SLOT_LABEL_FR[editingSlot]}`} onClose={() => setEditingSlot(null)}>
          {/* Le formulaire prend la plus grande part : six champs par ligne de sous-stat, le verdict tient en peu de place. */}
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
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
