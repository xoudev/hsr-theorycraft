/**
 * Manifeste de la box du compte Xou_ (UID 700638156) — 49 personnages débloqués.
 *
 * Source : liste fournie explicitement par le propriétaire du compte. Ne rien ajouter ici
 * sans qu'il l'ait débloqué. Les IDs sont les IDs officiels du jeu (vérifiés contre
 * StarRailRes `index_new/fr/characters.json`).
 *
 * Le Pionnier compte pour 1 personnage mais possède 3 profils de build (une Voie = un build) :
 * 49 personnages -> 51 profils de scoring.
 */

export interface BoxProfile {
  /** ID de personnage du jeu servant de clé de profil (le Pionnier utilise l'ID « playergirl »). */
  readonly id: string;
  /** IDs alternatifs renvoyés par l'API (ex. Pionnier masculin 8007 -> profil 8008). */
  readonly aliases: readonly string[];
  /** Nom affiché si le nom du jeu n'est pas exploitable (ex. {NICKNAME}). */
  readonly displayName?: string;
  /** Regroupement d'affichage : les 3 Voies du Pionnier = 1 personnage de la box. */
  readonly group?: 'trailblazer';
}

export const ACCOUNT = { nickname: 'Xou_', uid: '700638156' } as const;

const p = (id: string, extra: Partial<Omit<BoxProfile, 'id'>> = {}): BoxProfile => ({
  id,
  aliases: extra.aliases ?? [],
  ...(extra.displayName ? { displayName: extra.displayName } : {}),
  ...(extra.group ? { group: extra.group } : {}),
});

export const BOX_PROFILES: readonly BoxProfile[] = [
  // ---- 5★ (27 personnages, 29 profils) ----
  p('8008', { aliases: ['8007'], displayName: 'Pionnier (Souvenir)', group: 'trailblazer' }),
  p('8006', { aliases: ['8005'], displayName: 'Pionnier (Harmonie)', group: 'trailblazer' }),
  p('8010', { aliases: ['8009'], displayName: 'Pionnier (Allégresse)', group: 'trailblazer' }),
  p('1003'), // Himeko
  p('1004'), // Welt
  p('1005'), // Kafka
  p('1006'), // Louve d'argent (Nihilité)
  p('1101'), // Bronya
  p('1102'), // Seele
  p('1104'), // Gepard
  p('1107'), // Clara
  p('1203'), // Luocha
  p('1211'), // Bailu
  p('1213'), // Dan Heng • Imbibitor Lunae
  p('1302'), // Argenti
  p('1303'), // Ruan Mei
  p('1304'), // Aventurine
  p('1305'), // Dr Ratio
  p('1306'), // Sparkle
  p('1307'), // Cygne noir
  p('1308'), // Achéron
  p('1309'), // Robin
  p('1314'), // Jade
  p('1401'), // La Grande Herta
  p('1407'), // Castorice
  p('1502'), // Yao Guang
  p('1506'), // Louve d'argent Niv. 999 (Allégresse)
  p('1509'), // Gilgamesh
  p('1511'), // Aiôn ★ Aha (Allégresse)
  // ---- 4★ (22 personnages) ----
  p('1001'), // March 7th (Préservation / Glace)
  p('1002'), // Dan Heng
  p('1008'), // Arlan
  p('1009'), // Asta
  p('1013'), // Herta
  p('1103'), // Serval
  p('1105'), // Natasha
  p('1106'), // Pela
  p('1108'), // Sampo
  p('1109'), // Hook
  p('1110'), // Lynx
  p('1111'), // Luka
  p('1201'), // Qingque
  p('1202'), // Tingyun
  p('1206'), // Sushang
  p('1207'), // Yukong
  p('1210'), // Guinaifen
  p('1214'), // Xueyi
  p('1215'), // Hanya
  p('1223'), // Moze
  p('1301'), // Gallagher
  p('1312'), // Micha
];

export const BOX_PROFILE_IDS: ReadonlySet<string> = new Set(BOX_PROFILES.map((b) => b.id));

const aliasIndex = new Map<string, string>();
for (const b of BOX_PROFILES) {
  aliasIndex.set(b.id, b.id);
  for (const a of b.aliases) aliasIndex.set(a, b.id);
}

/** Normalise un ID venant d'un import (ex. 8007 -> 8008). `undefined` si hors box. */
export function resolveBoxProfileId(rawId: string): string | undefined {
  return aliasIndex.get(rawId);
}

/** Nombre de personnages distincts (le Pionnier compte pour 1). */
export function countBoxCharacters(): number {
  const groups = new Set<string>();
  let n = 0;
  for (const b of BOX_PROFILES) {
    if (b.group) {
      if (!groups.has(b.group)) {
        groups.add(b.group);
        n++;
      }
    } else n++;
  }
  return n;
}
