/**
 * Fiche personnage v5 : une vitrine façon site de lancement, puis le détail qui défile.
 * Décision de l'écran : « que dois-je améliorer sur ce perso ? ».
 *  - Vitrine (un écran de haut) : l'art en pied du perso au centre, en très grand, sur deux orbites qui
 *    reprennent le rail du logo ; les six reliques en arc tout autour (caverne à gauche, pieds et
 *    ornements à droite) ; en bas, le nom en très grand, la phrase qui résume, trois chiffres clés.
 *  - Sous la vitrine : une barre de sections collante (À faire, Build conseillé, Détail des reliques,
 *    Stats et traces) et les sections elles-mêmes, qui apparaissent au défilement.
 *  - Saisie d'une relique et critères du build : panneau par-dessus la page, la vitrine reste derrière.
 * Manette et clavier : LT / RT ou Page préc. / suiv. = perso précédent / suivant (ordre alphabétique) ;
 * B / Échap = fermer le panneau ouvert, sinon retour à Mes personnages. Suppression d'une relique annulable.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { CHAR_STAT_KEYS, CHAR_STAT_META, RELIC_SLOTS, SLOT_LABEL_FR, FLAT_TO_PERCENT, type CharStatKey, type RelicSlot, type SubstatKey } from '../../domain/stats';
import type { TraceKey } from '../../domain/types';
import { BOX, FRIBBELS_URL, PRYDWEN_BASE, ROLL_TABLE, characterArtUrl, coneArtUrl, coneIconUrl, elementColor, getCharacter, getLightCone, profileDisplayName, setPieceIconUrl } from '../../data/gameData';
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
import { RelicOrbit, equippedSets } from '../components/RelicStage';
import { Reveal } from '../components/motion';
import { CountUp, NameReveal, usePointerDepth } from '../components/depth';
import { useReducedMotion } from '../hooks';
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

type SectionId = 'todo' | 'build' | 'relics' | 'stats';
const SECTION_IDS: readonly SectionId[] = ['todo', 'build', 'relics', 'stats'];
const sectionDomId = (id: SectionId) => `fiche-${id}`;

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
  const [activeSection, setActiveSection] = useState<SectionId>('todo');
  const reduced = useReducedMotion();
  // Vitrine par plans : suit le pointeur, ou la relique focalisée au clavier et à la manette.
  const heroRef = useRef<HTMLElement>(null);
  usePointerDepth(heroRef, { followFocus: true });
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
  // Section visible : la barre des sections la souligne (bande au milieu de l'écran, la plus lue).
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = SECTION_IDS.find((s) => sectionDomId(s) === e.target.id);
          if (e.isIntersecting && id) setActiveSection(id);
        }
      },
      { rootMargin: '-35% 0px -55% 0px' },
    );
    for (const id of SECTION_IDS) {
      const el = document.getElementById(sectionDomId(id));
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [profileId]);

  // Commandes TV : perso voisin (LT / RT, Page préc. / suiv.) et retour (B / Échap), désactivées tiroir ouvert.
  const drawerOpen = editingSlot !== null || editingBuild;
  useTvBinding('itemPrev', drawerOpen ? null : { label: 'Perso précédent', run: () => goTo(prevId) });
  useTvBinding('itemNext', drawerOpen ? null : { label: 'Perso suivant', run: () => goTo(nextId) });
  useTvBinding(
    'back',
    drawerOpen
      ? {
          label: 'Fermer',
          run: () => {
            if (editingSlot !== null) setEditingSlot(null);
            else setEditingBuild(false);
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
  /** Défile jusqu'à une section ; son titre prend le focus (le clavier et le lecteur d'écran reprennent là). */
  const goToSection = (id: SectionId) => {
    const el = document.getElementById(sectionDomId(id));
    if (!el) return;
    el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    el.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  };
  /** Remonte à la vitrine, focus sur la première relique (lien « saisir ses reliques » de la section À faire). */
  const focusRelics = () => {
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    document.querySelector<HTMLElement>('[data-slot="HEAD"]')?.focus({ preventScroll: true });
  };
  const worn = equippedSets(ch?.relics ?? {});
  const wornList = [...worn.cavern, ...worn.planar];
  /** Boutons « pilule » des pages de détail de télé : translucides, pleins (couleur inverse) quand ils ont le focus. */
  const pill =
    'tv-pill inline-flex min-h-12 items-center gap-2.5 rounded-full bg-surface-3/85 px-6 text-meta font-medium text-ink transition-colors hover:bg-surface-3 active:bg-surface-2';



  return (
    <div className="stage relative isolate bg-bg text-ink">
      {/* Vitrine : un écran de haut, l'art en pied au centre, les reliques en arc autour. Toujours sombre (.stage) ;
          la barre des sections dépasse sous la vitrine, ce qui annonce qu'il y a une suite en dessous. */}
      <section
        ref={heroRef}
        aria-labelledby="fiche-name"
        style={{ '--element': elementColor(c.element) } as CSSProperties}
        className="depth-host relative isolate flex flex-col overflow-hidden px-5 pt-3 pb-8 sm:px-8 tv:grid tv:min-h-[calc(100svh-4.5rem)] tv:grid-rows-[auto_minmax(0,1fr)_auto] tv:px-[4vw] tv:pt-[2.5vh] tv:pb-[3.5vh]"
      >
        {/* Ambiance : l'art très flou teinte l'écran aux couleurs du perso. Décoratif. */}
        <GameImg src={characterArtUrl(profileId)} width={376} height={512} className="depth-far absolute inset-0 -z-30 h-full w-full scale-125 object-cover opacity-15 blur-3xl tv:opacity-30" />
        {/* Lumière de l'élément qui suit le pointeur (ou la relique focalisée à la manette). Décoratif. */}
        <div aria-hidden className="element-light" />
        <OrbitRings />
        {/* vt-char-art : l'affiche cliquée sur l'accueil se transforme en cet art (transition de page). */}
        <Portrait
          profileId={profileId}
          priority
          className="vt-char-art depth-mid scroll-recede relative -z-10 order-2 mx-auto mt-2 aspect-[4/5] w-full max-w-[560px] tv:absolute tv:inset-x-[14%] tv:top-[1vh] tv:bottom-[-2vh] tv:order-none tv:mx-0 tv:mt-0 tv:aspect-auto tv:w-auto tv:max-w-none"
        />
        {/* Voile du bas : le nom et les chiffres passent sur les jambes du perso, le contraste ne dépend pas de l'art (mesuré). */}
        <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 hidden h-[50%] bg-gradient-to-t from-bg from-30% via-bg/80 via-60% to-transparent tv:block" />

        <div className="order-1 tv:order-none tv:row-start-1">
          <nav aria-label="Retour et personnages voisins" className="flex flex-wrap items-center gap-x-2 text-[15px]">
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
        </div>

        <div className="order-3 mt-4 min-w-0 tv:order-none tv:row-start-3 tv:mt-0 tv:flex tv:items-end tv:justify-between tv:gap-[4vw]">
          {/* Voile local (TV) : un halo sombre sous le bloc d'identité seulement, pour que les libellés et le nom
              restent lisibles quand ils passent sur l'art, sans assombrir le perso au centre (contraste mesuré). */}
          <div className="relative min-w-0 tv:max-w-[62%] tv:before:pointer-events-none tv:before:absolute tv:before:-inset-x-[5vw] tv:before:-inset-y-[5vh] tv:before:-z-10 tv:before:bg-[radial-gradient(closest-side,var(--bg)_70%,transparent)]">
            <p className="hero-in flex flex-wrap items-center gap-x-5 gap-y-1 text-meta text-ink-muted">
              <RarityMark rarity={c.rarity} large />
              <ElementIcon element={c.element} size={22} withLabel />
              <PathIcon path={c.path} size={22} withLabel />
              {build.role && <span>{ROLE_LABEL[build.role]}</span>}
            </p>
            {/* Le nom en très grand, la signature des sites de lancement : seule exception à l'échelle de titres. */}
            {/* Le nom monte lettre par lettre à chaque ouverture de fiche (une fois). */}
            <h1 id="fiche-name" aria-label={name} className="display mt-1 text-[clamp(3rem,min(12vh,10vw),9.5rem)] leading-[0.92] [text-wrap:balance]">
              <NameReveal text={name} replayKey={profileId} />
            </h1>
            <p className="hero-in mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-lead" style={{ '--hero-delay': '220ms' } as CSSProperties}>
              <StatusLabel status={report.status} large />
              <span>{statusSentence(report)}</span>
            </p>
            <div className="hero-in mt-6 flex flex-wrap gap-3" style={{ '--hero-delay': '320ms' } as CSSProperties}>
              <button type="button" data-tv-autofocus onClick={() => goToSection('todo')} className={pill}>
                Voir quoi faire
                {todoCount !== null && <Num className="text-ink-muted">{todoCount}</Num>}
              </button>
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

          <div className="hero-in mt-6 min-w-0 tv:mt-0 tv:max-w-[34%] tv:text-right" style={{ '--hero-delay': '420ms' } as CSSProperties}>
            {report.status !== 'NO_DATA' && (
              <dl className="flex flex-wrap gap-x-[clamp(1.5rem,3vw,3.5rem)] gap-y-3 tv:justify-end">
                <div>
                  <dt className="text-meta text-ink-muted">Avancement</dt>
                  <dd className="num text-title font-semibold">{pct === null ? '?' : <CountUp key={profileId} value={Math.round(pct * 100)} format={(n) => `${Math.round(n)} %`} />}</dd>
                </div>
                <div>
                  <dt className="text-meta text-ink-muted">Actions</dt>
                  <dd className="num text-title font-semibold">{todoCount === null ? '?' : <CountUp key={profileId} value={todoCount} />}</dd>
                </div>
                <div>
                  <dt className="text-meta text-ink-muted">Reliques</dt>
                  <dd className="num text-title font-semibold">
                    <CountUp key={profileId} value={relicCount} />
                    /6
                  </dd>
                </div>
              </dl>
            )}
            {wornList.length > 0 && (
              <p className="mt-3 text-meta text-ink-muted">
                Sets portés :{' '}
                {wornList.map(([id, n], i) => (
                  <span key={id}>
                    {i > 0 && ' · '}
                    <span className="text-ink">{setName(id)}</span> <Num>({n})</Num>
                  </span>
                ))}
              </p>
            )}
          </div>
        </div>

        <RelicOrbit relics={ch?.relics ?? {}} scores={report.relicScores} activeSlot={editingSlot} onOpen={openSlot} className="depth-near order-4 mt-8 tv:order-none tv:row-start-2 tv:mt-0 tv:self-center tv:py-[2vh]" />
      </section>

      {/* Barre des sections : collée en haut pendant le défilement ; la section lue est soulignée d'or. */}
      <nav aria-label="Sections de la fiche" className="sticky top-0 z-20 border-y border-line bg-bg/95">
        <ul className="tv-scroll flex gap-1 overflow-x-auto px-3 py-2 sm:px-6 tv:px-[calc(4vw-0.75rem)]">
          {SECTIONS.map((s) => {
            const on = activeSection === s.id;
            return (
              <li key={s.id} className="shrink-0">
                <button
                  type="button"
                  aria-current={on ? 'location' : undefined}
                  onClick={() => goToSection(s.id)}
                  className={cx(
                    'relative flex min-h-12 items-center gap-2 rounded-md px-3 text-meta whitespace-nowrap transition-colors hover:bg-surface-2 active:bg-surface-3',
                    on ? 'font-semibold text-ink' : 'text-ink-muted',
                  )}
                >
                  {s.label}
                  {s.meta && <Num className="text-ink-muted">{s.meta}</Num>}
                  {on && <span aria-hidden className="absolute inset-x-3 bottom-0.5 h-[3px] rounded-full bg-accent" />}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="fiche-sections px-5 pb-16 sm:px-8 tv:px-[4vw] tv:pb-[12vh]">
        <FicheSection id="todo" title="À faire">
          {pct !== null && (
        <Explain summary="Comment l’avancement est calculé" className="mb-6">
          <p>
            C’est la moyenne de trois parts connues : les stats à atteindre, la qualité des 6 reliques, et le niveau des traces importantes. Une pièce absente, avec la
            mauvaise stat principale ou hors des sets conseillés compte pour zéro.
          </p>
        </Explain>
          )}
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <section aria-labelledby="todo-title">
            <h3 id="todo-title" className="text-[18px] font-semibold">
              Actions, de la plus urgente à la moins urgente
            </h3>
            {report.status === 'NO_DATA' ? (
              <p className="mt-3 text-ink-muted">
                Rien à proposer tant qu’on ne connaît pas ses reliques.{' '}
                <a href={href({ name: 'data' })} className="underline underline-offset-2 hover:text-ink">
                  Importer ma vitrine
                </a>{' '}
                ou{' '}
                <button type="button" className="underline underline-offset-2 hover:text-ink" onClick={focusRelics}>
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
                  const relic = slot ? ch?.relics[slot] : undefined;
                  return (
                    <li key={i} className="scroll-in flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                      <span className={cx('w-20 shrink-0 text-[13px] font-medium', pm.cls)}>{pm.label}</span>
                      {/* La pièce concernée, quand l'action en vise une : on la reconnaît avant de lire. Décoratif (le message la nomme). */}
                      {relic ? (
                        <GameImg src={setPieceIconUrl(relic.setId, relic.slot)} width={40} height={40} className="hidden size-10 shrink-0 rounded-md bg-surface-2 sm:block" />
                      ) : (
                        <span aria-hidden className="hidden size-10 shrink-0 sm:block" />
                      )}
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
              <h3 id="thr-title" className="text-[18px] font-semibold">
                Stats à atteindre
              </h3>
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
                    <li key={i} className="scroll-in">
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
        </FicheSection>

        <FicheSection id="build" title="Build conseillé">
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
        <div className="grid gap-10 lg:grid-cols-2">
          <div className="space-y-8">
            <section aria-labelledby="sets-title">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 id="sets-title" className="text-[18px] font-semibold">
                  Sets de reliques
                </h3>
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
              <h3 id="main-title" className="text-[18px] font-semibold">
                Stat principale conseillée
              </h3>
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
                <h3 id="w-title" className="text-[18px] font-semibold">
                  Sous-stats utiles
                </h3>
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
              <h3 id="lc-title" className="text-[18px] font-semibold">
                Cônes de lumière, du meilleur au plus accessible
              </h3>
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
              <h3 id="tr-title" className="text-[18px] font-semibold">
                Traces à monter en priorité
              </h3>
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
        </FicheSection>

        <FicheSection id="relics" title="Détail des reliques" aside={<Num className="text-meta text-ink-muted">{relicCount}/6 pièces saisies</Num>}>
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
                    <Button className="-ml-2" variant="ghost" onClick={() => openSlot(slot)} aria-haspopup="dialog">
                      {r ? 'Modifier' : 'Saisir la pièce'} <span className="sr-only">{SLOT_LABEL_FR[slot]}</span>
                    </Button>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
        </FicheSection>

        <FicheSection id="stats" title="Stats et traces">
          <StatsAndTraces key={`${profileId}-${ch?.updatedAt ?? ''}`} profileId={profileId} />
        </FicheSection>
      </div>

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

/** Orbites tracées derrière le perso : le rail elliptique du logo, en grand (motif d'identité). Décoratif. */
function OrbitRings() {
  return (
    <svg aria-hidden viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" className="depth-near pointer-events-none absolute inset-0 -z-20 hidden h-full w-full tv:block">
      <ellipse className="orbit-ring" pathLength={1} cx="800" cy="420" rx="560" ry="300" transform="rotate(-10 800 420)" fill="none" stroke="var(--color-accent)" strokeOpacity=".32" strokeWidth="1.5" />
      <ellipse
        className="orbit-ring"
        style={{ animationDelay: '450ms' }}
        pathLength={1}
        cx="800"
        cy="420"
        rx="720"
        ry="380"
        transform="rotate(7 800 420)"
        fill="none"
        stroke="var(--color-ink)"
        strokeOpacity=".12"
        strokeWidth="1"
      />
    </svg>
  );
}

/** Section du détail : grand titre serif, contenu qui monte à l'écran la première fois qu'on l'atteint. */
function FicheSection({ id, title, aside, children }: { id: SectionId; title: string; aside?: ReactNode; children: ReactNode }) {
  const domId = sectionDomId(id);
  return (
    <Reveal as="section" id={domId} labelledBy={`${domId}-title`} className="scroll-mt-20 border-b border-line py-[clamp(3rem,9vh,6.5rem)] last:border-b-0">
      <div className="mb-[clamp(1.5rem,4vh,3rem)] flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        {/* tabIndex -1 : la barre des sections y pose le focus après le défilement. */}
        <h2 id={`${domId}-title`} tabIndex={-1} className="display text-[clamp(2.5rem,min(8vh,7vw),5.5rem)] outline-none">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </Reveal>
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
        <h3 id="st-title" className="text-[18px] font-semibold">
          Stats du personnage
        </h3>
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
        <h3 id="tl-title" className="text-[18px] font-semibold">
          Niveaux des traces
        </h3>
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
