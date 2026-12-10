/**
 * COUCHE 2 — Builds vérifiés Meta 4.7 (priorité absolue sur les données auto-générées).
 *
 * Contenu = transcription STRICTE de la spécification fournie par le propriétaire du compte.
 * Règles de rédaction :
 *  - aucun set / cône / palier / trace n'est ajouté s'il n'est pas dans la spec ;
 *  - un champ non fourni reste vide et l'UI affiche « non fourni » (ou hérite des données
 *    communautaires StarRailScore avec le badge correspondant) ;
 *  - les IDs sont les IDs officiels du jeu ; `verified-builds.test.ts` vérifie que chaque ID
 *    existe dans les données générées et que chaque set est du bon type (caverne / planaire).
 *
 * Poids des sous-stats : la spec ne les fournit pas -> `substatWeights` absent = poids
 * StarRailScore, affichés avec leur origine. Seules les règles négatives les modifient (poids 0 + malus).
 */
import type { NegativeRule, VerifiedBuild } from '../domain/types';

/** Sets de reliques (ID officiel -> nom FR du jeu en commentaire). */
export const SET = {
  MUSKETEER: '102', // Mousquetaire du blé sauvage
  EAGLE: '110', // Aigle de la frontière du crépuscule
  GRAND_DUKE: '115', // Grand duc incandescendre
  PRISONER: '116', // Prisonnier enchaîné
  PIONEER_DIVER: '117', // Exploratrice des abîmes (Pioneer Diver of Dead Waters)
  WATCHMAKER: '118', // Horloger, maître des machinations oniriques
  SACERDOS: '121', // Supplice du prêtre (Sacerdos' Relived Ordeal)
  SCHOLAR: '122', // Perdition dans l'Érudition (Scholar Lost in Erudition)
  POET: '124', // Poétesse du déclin funèbre (Poet of Mourning Collapse)
  VALKYRIE: '125', // Valkyrie du soleil et de la foudre
  RECLUSE: '128', // Ermite des étoiles (Self-Enshrouded Recluse)
  MAGICAL_GIRL: '129', // Illustre magical girl (Ever-Glorious Magical Girl)
  DIVINER: '130', // Oracle des horizons lointains (Diviner of Distant Reach)
  DREAMLIT_ACTOR: '133', // Actrice des songes étoilés (Dreamlit Actor)
  // Planaires
  FLEET: '302', // Flotte de l'éternel
  PAN_COSMIC: '303', // Entreprise commerciale intersidérale
  VONWACQ: '308', // La vie sur Vonwacq
  BROKEN_KEEL: '310', // Quille brisée
  IZUMO: '314', // Vie présente d'Izumo et royaume divin de Takama
  DURAN: '315', // Duran, dynastie des loups
  LUSHAKA: '317', // Lushaka, les mers englouties
  BONE_COLLECTION: '319', // Tranquille demeure des os
  GIANT_TREE: '320', // Arbre géant des réflexions profondes
  REVELRY: '322', // Rives enivrantes (Revelry by the Sea)
  AMPHOREUS: '323', // Amphoreus, la terre éternelle
  PUNKLORDE: '325', // Punklorde : niveau zéro
  GODS_JOY: '329', // Moment d'allégresse divin (God's Moment of Joy)
} as const;

/** Cônes de lumière (ID officiel -> nom FR du jeu en commentaire). */
export const LC = {
  MESHING_COGS: '20012', // Roues d'engrenage (« Rouages »)
  POST_OP: '21000', // Conversation post-opératoire
  GOOD_NIGHT: '21001', // Bonne nuit et dors bien
  MEMORIES_PAST: '21004', // Souvenirs du passé
  SHARED_FEELING: '21007', // Sentiment partagé
  PEARLS_OF_SWEAT: '21015', // Résolution brillante (Resolution Shines As Pearls of Sweat)
  QUID_PRO_QUO: '21021', // Échange de bons procédés
  ANOTHER_PEACEFUL_DAY: '21034', // Encore une belle journée qui s'annonce
  BOUNDLESS_CHOREO: '21044', // Danse endiablée
  VICTORY_BLINK: '21050', // Victoire éclair
  SWEAT_NOW: '21052', // Transpire, tu pleureras moins
  FLOWER_REMEMBERS: '21057', // Les fleurs n'oublient pas
  HOLIDAY_THERMAE: '21061', // Virée festive aux thermes
  MUSHY_SHROOMY: '21064', // L'Odyssée de Champi
  TODAYS_GOOD_LUCK: '21065', // Un jour de chance
  BEFORE_TUTORIAL: '22000', // Avant que le tutoriel ne commence
  TOMORROWS_JOURNEY: '22002', // Au nom du voyage de demain
  PINK_TOMORROW: '22006', // Envol vers un lendemain rosé
  PATIENCE: '23006', // Juste de la patience (signature Kafka)
  PAST_SELF_MIRROR: '23019', // Reflet du passé
  ALONG_PASSING_SHORE: '23024', // Le long de la rive
  FLOWING_NIGHTGLOW: '23026', // Lumières nocturnes
  SCENT_ALONE: '23032', // Essence de l'encens
  UNREACHABLE_VEIL: '23037', // L'impénétrable à portée de main
  FAREWELLS: '23040', // Des adieux encore plus beaux
  WHEN_SHE_DECIDED: '23054', // Lorsqu'elle décida de voir
  COSMIC_CITY: '23057', // Terrain de jeu universel (Welcome to the Cosmic City)
  FIRST_ECHO_AHA: '23065', // Au premier écho d'Aha
  ETERNAL_CALCULUS: '24004', // Calcul éternel
  MEMORYS_CURTAIN: '24005', // Le rideau de la mémoire ne tombe jamais
} as const;

const NO_SPEED_CASTORICE: NegativeRule = {
  stat: 'SpeedDelta',
  penaltyPerRoll: 1,
  message: 'VIT interdite : Castorice doit rester STRICTEMENT sous 95 VIT hors combat (bonus 4p Poète).',
};
const NO_SPEED_JADE_POET: NegativeRule = {
  stat: 'SpeedDelta',
  penaltyPerRoll: 1,
  message: 'VIT interdite sur le build lent 4p Poète de Jade.',
};

export const VERIFIED_BUILDS: readonly VerifiedBuild[] = [
  // ======================= Équipe 1 — Castorice (Souvenir / PV) =======================
  {
    profileId: '1407', // Castorice
    role: 'MAIN_DPS',
    setOptions: [
      { id: 'poet', label: '4p Poète + 2p Bone Collection', cavern: [{ count: 4, anyOf: [SET.POET] }], planar: [SET.BONE_COLLECTION] },
    ],
    mainStats: { BODY: ['CriticalDamageBase', 'CriticalChanceBase'], FOOT: ['HPAddedRatio'], NECK: ['HPAddedRatio'], OBJECT: ['HPAddedRatio'] },
    thresholds: [
      { stat: 'spd', max: 95, strictMax: true, context: 'oc', blocking: true, note: 'STRICTEMENT < 95 VIT hors combat' },
      { stat: 'hp', min: 8000, context: 'oc' },
      { stat: 'critRate', min: 60, max: 68, context: 'oc' },
      { stat: 'critDmg', min: 200, context: 'oc' },
    ],
    negativeRules: [NO_SPEED_CASTORICE],
    traces: [
      { trace: 'memoSkill', target: 10, rank: 1 },
      { trace: 'memoTalent', target: 10, rank: 1 },
      { trace: 'ultimate', target: 10, rank: 2 },
      { trace: 'talent', target: 10, rank: 3 },
      { trace: 'skill', target: 9, targetMax: 10, rank: 4 },
      { trace: 'basic', target: 1, rank: 5, keepLow: true },
    ],
    lightCones: [
      { id: LC.FAREWELLS, rank: 1 },
      { id: LC.FLOWER_REMEMBERS, rank: 2 },
      { id: LC.SWEAT_NOW, rank: 2 },
    ],
    notes: ['Cône de repli : cône 5★ hors-Voie à gros PV de base (non nommé dans la spec).', 'ATQ normale volontairement laissée niveau 1.'],
  },
  {
    profileId: '8008', // Pionnier Souvenir (RMC)
    role: 'SUPPORT',
    setOptions: [
      {
        id: 'sacerdos-spd',
        label: '2p Sacerdos + 2p Oracle/Valkyrie + Amphoreus',
        cavern: [
          { count: 2, anyOf: [SET.SACERDOS] },
          { count: 2, anyOf: [SET.DIVINER, SET.VALKYRIE] },
        ],
        planar: [SET.AMPHOREUS, SET.VONWACQ, SET.LUSHAKA],
      },
    ],
    mainStats: { BODY: ['CriticalDamageBase'], FOOT: ['SpeedDelta'], NECK: ['HPAddedRatio', 'DefenceAddedRatio'], OBJECT: ['SPRatioBase'] },
    thresholds: [
      { stat: 'spd', min: 160, context: 'oc' },
      { stat: 'critDmg', min: 180, ideal: 200, context: 'oc' },
    ],
    negativeRules: [],
    traces: [
      { trace: 'memoSkill', target: 10, rank: 1 },
      { trace: 'memoTalent', target: 10, rank: 1 },
      { trace: 'talent', target: 8, targetMax: 10, rank: 2 },
    ],
    lightCones: [
      { id: LC.PINK_TOMORROW, rank: 1, superimposition: 5 },
      { id: LC.MEMORYS_CURTAIN, rank: 1, superimposition: 5 },
      { id: LC.VICTORY_BLINK, rank: 1 },
    ],
    notes: [],
  },
  {
    profileId: '1301', // Gallagher
    role: 'SUSTAIN',
    setOptions: [{ id: 'valkyrie', label: '4p Valkyrie + 2p Arbre géant', cavern: [{ count: 4, anyOf: [SET.VALKYRIE] }], planar: [SET.GIANT_TREE] }],
    mainStats: { BODY: ['HealRatioBase'], FOOT: ['SpeedDelta'], NECK: ['HPAddedRatio', 'DefenceAddedRatio'], OBJECT: ['SPRatioBase'] },
    thresholds: [
      { stat: 'spd', min: 160, ideal: 180, context: 'oc' },
      { stat: 'breakEffect', min: 100, ideal: 150, context: 'oc' },
    ],
    negativeRules: [],
    traces: [
      { trace: 'talent', target: 10, rank: 1 },
      { trace: 'skill', target: 9, targetMax: 10, rank: 2 },
    ],
    lightCones: [
      { id: LC.SCENT_ALONE, rank: 1 },
      { id: LC.QUID_PRO_QUO, rank: 1 },
      { id: LC.POST_OP, rank: 1 },
      { id: LC.SHARED_FEELING, rank: 1 },
    ],
    notes: [],
  },
  {
    profileId: '1303', // Ruan Mei
    role: 'SUPPORT',
    setOptions: [{ id: 'watchmaker', label: '4p Horloger + 2p Vonwacq', cavern: [{ count: 4, anyOf: [SET.WATCHMAKER] }], planar: [SET.VONWACQ] }],
    mainStats: { BODY: ['HPAddedRatio', 'DefenceAddedRatio'], FOOT: ['SpeedDelta'], NECK: ['HPAddedRatio', 'DefenceAddedRatio'], OBJECT: ['SPRatioBase'] },
    thresholds: [
      { stat: 'breakEffect', min: 160, context: 'oc', note: '160 % hors combat' },
      { stat: 'breakEffect', min: 180, context: 'ic', note: '180 % en combat' },
      { stat: 'spd', min: 134, ideal: 160, context: 'oc' },
    ],
    negativeRules: [],
    traces: [
      { trace: 'ultimate', target: 10, rank: 1 },
      { trace: 'skill', target: 10, rank: 2 },
      { trace: 'talent', target: 8, targetMax: 10, rank: 3 },
    ],
    lightCones: [
      { id: LC.PAST_SELF_MIRROR, rank: 1 },
      { id: LC.MEMORIES_PAST, rank: 2 },
      { id: LC.MESHING_COGS, rank: 3 },
    ],
    notes: [],
  },

  // ======================= Équipe 2 — La Grande Herta (Érudition / AoE) =======================
  {
    profileId: '1401', // La Grande Herta
    role: 'MAIN_DPS',
    setOptions: [{ id: 'scholar', label: '4p Érudit + 2p Izumo', cavern: [{ count: 4, anyOf: [SET.SCHOLAR] }], planar: [SET.IZUMO] }],
    mainStats: {
      BODY: ['CriticalChanceBase', 'CriticalDamageBase'],
      FOOT: ['SpeedDelta', 'AttackAddedRatio'],
      NECK: ['IceAddedRatio', 'AttackAddedRatio'],
      OBJECT: ['AttackAddedRatio'],
    },
    thresholds: [
      { stat: 'critRate', min: 80, ideal: 90, context: 'oc' },
      { stat: 'critDmg', min: 150, context: 'oc' },
      { stat: 'atk', min: 3000, context: 'oc' },
    ],
    negativeRules: [],
    traces: [],
    lightCones: [
      { id: LC.UNREACHABLE_VEIL, rank: 1 },
      { id: LC.ANOTHER_PEACEFUL_DAY, rank: 2, superimposition: 5 },
      { id: LC.ETERNAL_CALCULUS, rank: 3, superimposition: 5 },
    ],
    notes: [],
  },
  {
    profileId: '1314', // Jade
    role: 'SUB_DPS',
    setOptions: [
      {
        id: 'poet-slow',
        label: '4p Poète (build lent, sans VIT) + 2p Izumo/Duran',
        cavern: [{ count: 4, anyOf: [SET.POET] }],
        planar: [SET.IZUMO, SET.DURAN],
        negativeRules: [NO_SPEED_JADE_POET],
      },
      { id: 'grand-duke', label: '4p Grand-duc + 2p Izumo/Duran', cavern: [{ count: 4, anyOf: [SET.GRAND_DUKE] }], planar: [SET.IZUMO, SET.DURAN] },
    ],
    mainStats: { BODY: ['CriticalChanceBase', 'CriticalDamageBase'], FOOT: ['AttackAddedRatio'], NECK: ['QuantumAddedRatio'], OBJECT: ['AttackAddedRatio'] },
    thresholds: [],
    negativeRules: [],
    traces: [],
    lightCones: [],
    notes: ['Paliers, traces et cônes non fournis dans la spec vérifiée.'],
  },
  {
    profileId: '1309', // Robin
    role: 'SUPPORT',
    setOptions: [
      {
        id: 'musketeer-prisoner',
        label: '2p Mousquetaire + 2p Prisonnier + Vonwacq/Lushaka',
        cavern: [
          { count: 2, anyOf: [SET.MUSKETEER] },
          { count: 2, anyOf: [SET.PRISONER] },
        ],
        planar: [SET.VONWACQ, SET.LUSHAKA],
      },
    ],
    mainStats: { BODY: ['AttackAddedRatio'], FOOT: ['AttackAddedRatio'], NECK: ['AttackAddedRatio'], OBJECT: ['SPRatioBase'] },
    thresholds: [
      { stat: 'atk', min: 4000, context: 'oc' },
      { stat: 'spd', min: 120, context: 'oc' },
    ],
    negativeRules: [],
    traces: [],
    lightCones: [
      { id: LC.FLOWING_NIGHTGLOW, rank: 1 },
      { id: LC.TOMORROWS_JOURNEY, rank: 2, superimposition: 5 },
    ],
    notes: [],
  },
  {
    profileId: '1304', // Aventurine
    role: 'SUSTAIN',
    setOptions: [{ id: 'recluse', label: '4p Ermite (Self-Enshrouded Recluse) + 2p Quille brisée', cavern: [{ count: 4, anyOf: [SET.RECLUSE] }], planar: [SET.BROKEN_KEEL] }],
    mainStats: { BODY: ['DefenceAddedRatio'], FOOT: ['SpeedDelta'], NECK: ['DefenceAddedRatio'], OBJECT: ['DefenceAddedRatio'] },
    thresholds: [
      { stat: 'def', min: 4000, context: 'oc' },
      { stat: 'spd', min: 134, context: 'oc' },
      { stat: 'effectRes', min: 30, context: 'oc' },
    ],
    negativeRules: [],
    traces: [],
    lightCones: [],
    notes: ['Cônes et traces non fournis dans la spec vérifiée.'],
  },

  // ======================= Équipe 3 — Allégresse =======================
  {
    profileId: '1506', // Louve d'argent Niv. 999
    role: 'MAIN_DPS',
    setOptions: [{ id: 'magical-girl', label: '4p Magical Girl + 2p Punklorde', cavern: [{ count: 4, anyOf: [SET.MAGICAL_GIRL] }], planar: [SET.PUNKLORDE] }],
    mainStats: {
      BODY: ['CriticalChanceBase', 'CriticalDamageBase'],
      FOOT: ['SpeedDelta'],
      NECK: ['HPAddedRatio', 'DefenceAddedRatio'],
      OBJECT: ['DefenceAddedRatio', 'HPAddedRatio'],
    },
    thresholds: [{ stat: 'spd', min: 160, context: 'oc', blocking: true, note: 'Palier critique' }],
    negativeRules: [],
    traces: [
      { trace: 'enhancedBasic', rank: 1 },
      { trace: 'ultimate', rank: 2 },
      { trace: 'talent', rank: 2 },
      { trace: 'skill', rank: 3 },
      { trace: 'elationSkill', rank: 3 },
    ],
    lightCones: [
      { id: LC.COSMIC_CITY, rank: 1 },
      { id: LC.TODAYS_GOOD_LUCK, rank: 2 },
    ],
    notes: ['Scale sur DGT d\'Allégresse + Hidden MMR : aucun besoin d\'ERR, ni d\'ATQ% / DGT Imaginaire.', 'Traces : ordre de priorité seulement (niveaux cibles non fournis).'],
  },
  {
    profileId: '1511', // Aiôn ★ Aha
    role: 'SUPPORT',
    setOptions: [
      {
        id: 'dreamlit',
        label: '4p Dreamlit Actor (ou Oracle) + 2p Moment d\'allégresse divin (ou Vonwacq)',
        cavern: [{ count: 4, anyOf: [SET.DREAMLIT_ACTOR, SET.DIVINER] }],
        planar: [SET.GODS_JOY, SET.VONWACQ],
      },
    ],
    mainStats: { BODY: ['CriticalChanceBase'], FOOT: ['SpeedDelta'], NECK: ['HPAddedRatio', 'DefenceAddedRatio'], OBJECT: ['HPAddedRatio', 'DefenceAddedRatio'] },
    thresholds: [
      { stat: 'spd', min: 125, ideal: 150, context: 'oc', note: '125 puis 150+' },
      { stat: 'elation', min: 40, context: 'oc' },
    ],
    negativeRules: [],
    traces: [
      { trace: 'talent', rank: 1 },
      { trace: 'elationSkill', rank: 1 },
    ],
    lightCones: [
      { id: LC.FIRST_ECHO_AHA, rank: 1 },
      { id: LC.MUSHY_SHROOMY, rank: 2, superimposition: 5 },
    ],
    notes: ['Fonctionne au Wishpower : Corde ERR inutile.', 'Traces : ordre de priorité seulement (niveaux cibles non fournis).'],
  },
  {
    profileId: '1502', // Yao Guang
    role: 'SUPPORT',
    setOptions: [{ id: 'diviner', label: '4p Oracle + 2p Lushaka/Vonwacq', cavern: [{ count: 4, anyOf: [SET.DIVINER] }], planar: [SET.LUSHAKA, SET.VONWACQ] }],
    mainStats: { BODY: ['CriticalDamageBase', 'CriticalChanceBase'], FOOT: ['SpeedDelta'], NECK: ['HPAddedRatio', 'DefenceAddedRatio'], OBJECT: ['SPRatioBase'] },
    thresholds: [
      { stat: 'spd', min: 160, ideal: 200, context: 'oc', blocking: true, note: 'Palier critique 160–200' },
      { stat: 'critRate', min: 100, context: 'ic', note: 'Vise 100 % TC en combat' },
    ],
    negativeRules: [],
    traces: [],
    lightCones: [
      { id: LC.WHEN_SHE_DECIDED, rank: 1 },
      { id: LC.MUSHY_SHROOMY, rank: 2, superimposition: 5 },
    ],
    notes: [],
  },
  {
    profileId: '1203', // Luocha
    role: 'SUSTAIN',
    setOptions: [
      { id: 'valkyrie', label: '4p Valkyrie + 2p Quille brisée/Arbre géant', cavern: [{ count: 4, anyOf: [SET.VALKYRIE] }], planar: [SET.BROKEN_KEEL, SET.GIANT_TREE] },
    ],
    mainStats: { BODY: ['HealRatioBase', 'AttackAddedRatio'], FOOT: ['SpeedDelta'], NECK: ['AttackAddedRatio', 'HPAddedRatio'], OBJECT: ['SPRatioBase'] },
    thresholds: [
      { stat: 'spd', min: 160, context: 'oc' },
      { stat: 'effectRes', min: 30, context: 'oc' },
    ],
    negativeRules: [],
    traces: [],
    lightCones: [],
    notes: ['Cônes et traces non fournis dans la spec vérifiée.'],
  },

  // ======================= Équipe 4 — Achéron (Nihilité) =======================
  {
    profileId: '1308', // Achéron
    role: 'MAIN_DPS',
    setOptions: [
      { id: 'pioneer', label: '4p Pionnier des eaux mortes + 2p Izumo', cavern: [{ count: 4, anyOf: [SET.PIONEER_DIVER] }], planar: [SET.IZUMO] },
      {
        id: 'eagle',
        label: '4p Aigle + 2p Izumo',
        cavern: [{ count: 4, anyOf: [SET.EAGLE] }],
        planar: [SET.IZUMO],
        note: 'Seulement si l\'Eidolon « Affinitive » est débloqué.',
      },
    ],
    mainStats: {
      BODY: ['CriticalChanceBase', 'CriticalDamageBase'],
      FOOT: ['AttackAddedRatio', 'SpeedDelta'],
      NECK: ['AttackAddedRatio', 'ThunderAddedRatio'],
      OBJECT: ['AttackAddedRatio'],
    },
    thresholds: [],
    negativeRules: [],
    traces: [],
    lightCones: [
      { id: LC.ALONG_PASSING_SHORE, rank: 1 },
      { id: LC.BOUNDLESS_CHOREO, rank: 2 },
      { id: LC.HOLIDAY_THERMAE, rank: 2 },
      { id: LC.GOOD_NIGHT, rank: 2 },
    ],
    notes: [],
  },
  {
    profileId: '1006', // Louve d'argent (Nihilité — Rework)
    role: 'SUPPORT',
    setOptions: [{ id: 'eagle', label: '4p Aigle + 2p Vonwacq/Lushaka', cavern: [{ count: 4, anyOf: [SET.EAGLE] }], planar: [SET.VONWACQ, SET.LUSHAKA] }],
    mainStats: { OBJECT: ['SPRatioBase'] },
    thresholds: [
      { stat: 'effectHit', min: 50, ideal: 67, context: 'oc' },
      { stat: 'spd', min: 160, context: 'oc' },
    ],
    negativeRules: [],
    traces: [],
    lightCones: [],
    notes: ['Main stats Corps / Pieds / Sphère non fournies : héritées de StarRailScore (badge affiché).'],
  },
  {
    profileId: '1106', // Pela
    role: 'SUPPORT',
    setOptions: [{ id: 'eagle', label: '4p Aigle + 2p Vonwacq/Quille brisée', cavern: [{ count: 4, anyOf: [SET.EAGLE] }], planar: [SET.VONWACQ, SET.BROKEN_KEEL] }],
    mainStats: { OBJECT: ['SPRatioBase'] },
    thresholds: [
      { stat: 'effectHit', min: 67, context: 'oc' },
      { stat: 'spd', min: 160, context: 'oc' },
    ],
    negativeRules: [],
    traces: [],
    lightCones: [
      { id: LC.PEARLS_OF_SWEAT, rank: 1 },
      { id: LC.BEFORE_TUTORIAL, rank: 1 },
    ],
    notes: ['Main stats Corps / Pieds / Sphère non fournies : héritées de StarRailScore (badge affiché).'],
  },

  // ======================= Équipe 5 — DoT =======================
  {
    profileId: '1005', // Kafka (Rework)
    role: 'SUPPORT',
    setOptions: [
      { id: 'eagle', label: '4p Aigle + 2p Lushaka/Rives enivrantes', cavern: [{ count: 4, anyOf: [SET.EAGLE] }], planar: [SET.LUSHAKA, SET.REVELRY] },
      { id: 'prisoner', label: '4p Prisonnier + 2p Lushaka/Rives enivrantes', cavern: [{ count: 4, anyOf: [SET.PRISONER] }], planar: [SET.LUSHAKA, SET.REVELRY] },
    ],
    mainStats: { OBJECT: ['SPRatioBase'] },
    thresholds: [
      { stat: 'effectHit', min: 75, context: 'oc', blocking: true, note: 'Palier critique' },
      { stat: 'spd', min: 160, context: 'oc', blocking: true, note: 'Palier critique' },
    ],
    negativeRules: [],
    traces: [],
    lightCones: [
      { id: LC.BEFORE_TUTORIAL, rank: 1, superimposition: 5, note: 'Cône #1 global, devant sa signature' },
      { id: LC.PATIENCE, rank: 2, note: 'Signature' },
    ],
    notes: ['Main stats Corps / Pieds / Sphère non fournies : héritées de StarRailScore (badge affiché).'],
  },
  {
    profileId: '1307', // Cygne noir
    role: 'MAIN_DPS',
    setOptions: [
      { id: 'prisoner', label: '4p Prisonnier + 2p Rives enivrantes (ou Pan-cosmique)', cavern: [{ count: 4, anyOf: [SET.PRISONER] }], planar: [SET.REVELRY, SET.PAN_COSMIC] },
    ],
    mainStats: {},
    thresholds: [
      { stat: 'effectHit', min: 120, context: 'oc' },
      { stat: 'atk', min: 3600, context: 'oc', note: 'Si 2p Rives enivrantes' },
    ],
    negativeRules: [],
    traces: [],
    lightCones: [],
    notes: ['Main stats, traces et cônes non fournis : main stats héritées de StarRailScore.'],
  },
  {
    profileId: '1210', // Guinaifen
    role: 'SUB_DPS',
    setOptions: [
      {
        id: 'prisoner',
        label: '4p Prisonnier + 2p Lushaka/Flotte',
        cavern: [{ count: 4, anyOf: [SET.PRISONER] }],
        planar: [SET.LUSHAKA, SET.FLEET],
        note: 'Alternative « 2p/2p VIT » citée sans sets précis : à compléter via « Éditer les critères ».',
      },
    ],
    mainStats: {},
    thresholds: [
      { stat: 'effectHit', min: 67, context: 'oc' },
      { stat: 'spd', min: 134, ideal: 143, context: 'oc' },
    ],
    negativeRules: [],
    traces: [],
    lightCones: [],
    notes: ['Main stats, traces et cônes non fournis : main stats héritées de StarRailScore.'],
  },
];

export const VERIFIED_BY_ID: ReadonlyMap<string, VerifiedBuild> = new Map(VERIFIED_BUILDS.map((b) => [b.profileId, b]));
