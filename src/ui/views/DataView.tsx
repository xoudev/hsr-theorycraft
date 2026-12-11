/**
 * Import (vitrine UID via proxy local, collage JSON), export / import du compte, réglages, provenance des données.
 * Toute entrée externe est bornée en taille, parsée dans un try/catch puis validée par Zod.
 * Mode TV : écran de réglages de télé (modèle « left overlay » d'Android TV), les catégories en liste à
 * gauche, une seule catégorie affichée à droite, sans cadre (LT / RT ou Page préc. / suiv. pour passer de
 * l'une à l'autre). Sur téléphone, tout se suit.
 */
import { useRef, useState } from 'react';
import { ACCOUNT } from '../../data/box';
import { BOX, fribbelsSets, meta, profileDisplayName, relicPieces } from '../../data/gameData';
import { useDerived } from '../../store/useDerived';
import { createMihomoAdapter } from '../../import/mihomoAdapter';
import { ImportError, type ImportResult } from '../../import/ImportAdapter';
import { parseAccountExport, serializeAccount } from '../../import/nativeAdapter';
import { useAccount, emptyAccount } from '../../store/AccountStore';
import { MAX_IMPORT_BYTES, SettingsSchema } from '../../store/schemas';
import { Button, Explain, Label, Num, Panel, SEP, cx } from '../components/primitives';
import { ThemeChoice } from '../components/ThemeChoice';
import { PageHero } from '../components/PageHero';
import { useToast } from '../toast';
import { useTvBinding } from '../tv/TvInput';

const mihomo = createMihomoAdapter((id) => relicPieces[id]?.slot);
/** Catégories du menu latéral : id du panneau, libellé. */
const SECTIONS = [
  ['import', 'Importer ma vitrine'],
  ['backup', 'Sauvegarde'],
  ['appearance', 'Apparence'],
  ['thresholds', 'Seuils de qualité'],
  ['sources', 'Provenance des données'],
] as const;
type SectionId = (typeof SECTIONS)[number][0];
const FETCH_TIMEOUT_MS = 20_000;

function safeJsonParse(text: string): unknown {
  if (text.length > MAX_IMPORT_BYTES) throw new ImportError('Contenu trop volumineux (3 Mo max).');
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ImportError('Le texte collé n’est pas lisible (JSON invalide).');
  }
}

export function DataView() {
  const { state, dispatch } = useAccount();
  const { builds } = useDerived();
  // Persos dont aucune source (tes critères, build vérifié, optimiseur Fribbels) ne donne les sets.
  const unknownSetNames = builds
    .filter((b) => b.cavernSets === null)
    .map((b) => BOX.find((p) => p.id === b.profileId))
    .filter((p) => p !== undefined)
    .map(profileDisplayName);
  const [uid, setUid] = useState(state.uid || ACCOUNT.uid);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [pasted, setPasted] = useState('');
  const [lastResult, setLastResult] = useState<ImportResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const [active, setActive] = useState<SectionId>('import');
  const activeIdx = SECTIONS.findIndex(([id]) => id === active);
  const step = (delta: number) => setActive(SECTIONS[(activeIdx + delta + SECTIONS.length) % SECTIONS.length]![0]);
  useTvBinding('itemPrev', { label: 'Réglage précédent', run: () => step(-1) });
  useTvBinding('itemNext', { label: 'Réglage suivant', run: () => step(1) });
  /** En mode TV, seule la catégorie choisie est affichée ; ailleurs, toutes se suivent. */
  const shown = (id: SectionId) => cx('tv:border-0 tv:bg-transparent', active !== id && 'tv:hidden');
  /** Annulation des opérations qui remplacent tout le compte : on restaure l'instantané d'avant. */
  const undoTo = (snapshot: typeof state) => () => dispatch({ type: 'replace', state: snapshot });

  const applyMihomo = (raw: unknown) => {
    const result = mihomo.parse(raw);
    const before = state;
    dispatch({ type: 'applyImport', result });
    toast({ message: `Vitrine importée : ${result.characters.length} perso(s) mis à jour.`, tone: 'success', undo: undoTo(before) });
    setLastResult(result);
    setMessage({
      tone: 'ok',
      text: `${result.characters.length} personnage(s) mis à jour${result.player ? ` depuis la vitrine de ${result.player.nickname}` : ''}. Les autres personnages n'ont pas été modifiés.`,
    });
  };

  const syncUid = async () => {
    if (!/^\d{9,10}$/.test(uid)) {
      setMessage({ tone: 'err', text: 'UID invalide (9 ou 10 chiffres).' });
      return;
    }
    setBusy(true);
    setMessage(null);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(`/api/mihomo/sr_info_parsed/${uid}?lang=fr`, { signal: controller.signal, headers: { Accept: 'application/json' } });
      if (!res.ok) throw new ImportError(res.status === 404 ? 'Synchronisation indisponible ici (version statique du site) ou UID introuvable. Utilise la solution de secours juste en dessous.' : `Le service de vitrine a répondu par une erreur (${res.status}). Réessaie plus tard.`);
      const text = await res.text();
      applyMihomo(safeJsonParse(text));
    } catch (err) {
      console.error('[import] synchro UID', err);
      setMessage({
        tone: 'err',
        text: err instanceof ImportError ? err.message : err instanceof DOMException && err.name === 'AbortError' ? 'Le service met trop de temps à répondre : réessaie, ou utilise la solution de secours.' : 'Synchronisation impossible pour le moment. Utilise la solution de secours juste en dessous.',
      });
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  };

  const importPasted = () => {
    try {
      applyMihomo(safeJsonParse(pasted));
      setPasted('');
    } catch (err) {
      setMessage({ tone: 'err', text: err instanceof ImportError ? err.message : 'Import impossible.' });
    }
  };

  const exportAccount = () => {
    const blob = new Blob([serializeAccount(state)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hsr-theorycraft-${state.uid}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ message: `Export téléchargé (${Object.keys(state.characters).length} perso(s)).`, tone: 'success' });
  };

  const importAccount = async (file: File) => {
    try {
      if (file.size > MAX_IMPORT_BYTES) throw new ImportError('Fichier trop volumineux (3 Mo max).');
      const account = parseAccountExport(safeJsonParse(await file.text()));
      if (!window.confirm(`Remplacer le compte actuel par ce fichier (${Object.keys(account.characters).length} personnages) ?`)) return;
      const before = state;
      dispatch({ type: 'replace', state: account });
      setMessage({ tone: 'ok', text: 'Compte importé.' });
      toast({ message: 'Compte remplacé par le fichier importé.', tone: 'success', undo: undoTo(before) });
    } catch (err) {
      setMessage({ tone: 'err', text: err instanceof ImportError ? err.message : 'Fichier illisible.' });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const t = state.settings.verdictThresholds;
  const setThreshold = (k: keyof typeof t, v: number) => {
    const next = { ...state.settings, verdictThresholds: { ...t, [k]: v } };
    if (SettingsSchema.safeParse(next).success) dispatch({ type: 'setSettings', settings: next });
    else setMessage({ tone: 'err', text: 'Les seuils doivent aller en croissant : Provisoire, puis Bonne, puis Excellente.' });
  };

  return (
    /* Disposition « réglages de télé » : titre et catégories à gauche, la catégorie choisie à droite. */
    <>
      <PageHero title="Réglages" lead="Tes données restent sur cet appareil, dans ce navigateur. Pense à faire une sauvegarde avant de changer d’appareil." />
      <div className="space-y-10 px-5 pt-6 pb-10 sm:px-8 tv:grid tv:items-start tv:grid-cols-[minmax(16rem,24rem)_minmax(0,1fr)] tv:space-y-0 tv:p-0">
      <div className="tv-scroll hidden tv:sticky tv:top-[var(--bar-h)] tv:block tv:h-[calc(100svh-var(--bar-h))] tv:overflow-y-auto tv:border-r tv:border-line tv:bg-surface-2/60 tv:px-4 tv:py-[4vh]">
        {/* Marqueur de la catégorie courante : trait rouge (« vous êtes ici », comme la barre) + fond + gras, pas la couleur seule. */}
        <nav aria-label="Catégories des réglages">
          <ul className="space-y-1">
            {SECTIONS.map(([id, label]) => {
              const current = active === id;
              return (
                <li key={id}>
                  <button
                    type="button"
                    aria-current={current ? 'true' : undefined}
                    aria-controls={id}
                    data-tv-autofocus={current || undefined}
                    onClick={() => setActive(id)}
                    className={cx(
                      'tv-pill relative flex min-h-14 w-full items-center rounded-md px-4 text-left text-meta transition-colors',
                      current ? 'bg-surface-3 font-bold text-ink' : 'text-ink-muted hover:bg-surface-3/70 hover:text-ink active:bg-surface-3',
                    )}
                  >
                    {current && <span aria-hidden className="absolute top-3 bottom-3 left-0 w-1 rounded-[1px] bg-accent" />}
                    {label}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      <div className="tv:min-h-[100svh] tv:px-[3vw] tv:py-[4vh]">
        <div className="max-w-3xl space-y-10 tv:space-y-6">
          {message && (
            <div role={message.tone === 'err' ? 'alert' : 'status'} className={`rounded-md border px-4 py-3 ${message.tone === 'err' ? 'border-fail/40 text-fail' : 'border-ok/40 text-ok'}`}>
              {message.text}
            </div>
          )}

          <Panel id="import" className={shown('import')} title="Importer ma vitrine" description="Récupère les 8 personnages que tu exposes sur ton profil en jeu. Seuls ces 8 sont mis à jour, les autres ne bougent pas.">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <Label htmlFor="uid" hint="(9 ou 10 chiffres)">
                  Ton UID
                </Label>
                <input id="uid" inputMode="numeric" autoComplete="off" className="field num w-44" value={uid} onChange={(e) => setUid(e.target.value.replace(/\D/g, '').slice(0, 10))} />
              </div>
              <Button variant="primary" onClick={() => void syncUid()} disabled={busy} aria-busy={busy}>
                {busy ? 'Import en cours…' : 'Importer'}
              </Button>
            </div>
            {state.lastSync && (
              <p className="mt-3 text-[14px] text-ink-muted">
                Dernier import le <Num>{new Date(state.lastSync.at).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}</Num> ({state.lastSync.profileIds.length} perso
                {state.lastSync.profileIds.length > 1 ? 's' : ''}).
              </p>
            )}
            {lastResult && (lastResult.skipped.length > 0 || lastResult.warnings.length > 0) && (
              <ul className="mt-3 space-y-0.5 text-[14px] text-warn">
                {lastResult.skipped.map((s) => (
                  <li key={`s-${s.id}-${s.reason}`}>
                    Ignoré {s.id} : {s.reason}
                  </li>
                ))}
                {lastResult.warnings.slice(0, 8).map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}

            <Explain summary="Ça ne marche pas ? Solution de secours" className="mt-5">
              <p>
                Ouvre l’adresse <code className="num break-all text-ink">api.mihomo.me/sr_info_parsed/{uid || 'TON_UID'}?lang=fr</code> dans un autre onglet, copie tout le texte affiché et
                colle-le ci-dessous.
              </p>
              <Label htmlFor="paste">Texte copié</Label>
              <textarea
                id="paste"
                rows={4}
                className="field num w-full text-[13px]"
                placeholder='{"player": {...}, "characters": [...]}'
                value={pasted}
                onChange={(e) => setPasted(e.target.value.slice(0, MAX_IMPORT_BYTES))}
              />
              <Button className="mt-2" onClick={importPasted} disabled={pasted.trim().length === 0}>
                Importer ce texte
              </Button>
            </Explain>
          </Panel>

          <Panel
            id="backup"
            className={shown('backup')}
            title="Sauvegarde"
            description={
              <>
                <Num>{Object.keys(state.characters).length}</Num> personnage{Object.keys(state.characters).length > 1 ? 's' : ''} avec des données,{' '}
                <Num>{Object.keys(state.customBuilds).length}</Num> avec des critères modifiés.
              </>
            }
          >
            <div className="flex flex-wrap gap-2">
              <Button onClick={exportAccount}>Télécharger une sauvegarde</Button>
              <Button onClick={() => fileRef.current?.click()}>Restaurer une sauvegarde</Button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                aria-label="Fichier de sauvegarde"
                onChange={(e) => e.target.files?.[0] && void importAccount(e.target.files[0])}
              />
              <Button
                onClick={() => {
                  dispatch({ type: 'loadDemo' });
                  toast({ message: 'Démo ajoutée (Castorice et La Grande Herta), sans toucher à tes persos.', tone: 'success' });
                }}
              >
                Ajouter la démo
              </Button>
            </div>
            <div className="mt-6 border-t border-line pt-5">
              <p className="mb-2 text-[14px] text-ink-muted">Efface tous les personnages et critères enregistrés sur cet appareil. Tu pourras annuler juste après.</p>
              <Button
                variant="danger"
                onClick={() => {
                  if (!window.confirm('Effacer toutes les données de cet appareil (personnages et critères) ? Télécharge une sauvegarde avant si besoin.')) return;
                  const before = state;
                  dispatch({ type: 'replace', state: emptyAccount() });
                  toast({ message: 'Données effacées.', undo: undoTo(before) });
                }}
              >
                Tout effacer
              </Button>
            </div>
          </Panel>

          <Panel id="appearance" className={shown('appearance')} title="Apparence" description="« Système » suit le réglage clair ou sombre de ton appareil. Le haut de l’accueil, la vitrine de la fiche perso et la barre de navigation restent de nuit dans les deux thèmes ; le reste suit ce réglage.">
            <ThemeChoice name="theme-settings" />
          </Panel>

          <Panel id="thresholds" className={shown('thresholds')} title="Seuils de qualité" description="À partir de quelle qualité une relique est jugée Provisoire, Bonne ou Excellente.">
            <div className="grid gap-4 sm:grid-cols-3">
              {(
                [
                  ['transition', 'Provisoire dès'],
                  ['solid', 'Bonne dès'],
                  ['godRoll', 'Excellente dès'],
                ] as const
              ).map(([k, l]) => (
                <div key={k}>
                  <Label htmlFor={`th-${k}`}>{l} (%)</Label>
                  <input
                    key={`${k}-${t[k]}`}
                    id={`th-${k}`}
                    type="number"
                    min={0}
                    max={100}
                    className="field num w-full"
                    defaultValue={t[k]}
                    onBlur={(e) => setThreshold(k, Number(e.target.value))}
                  />
                </div>
              ))}
            </div>
            <p className="mt-3 text-[14px] text-ink-muted">
              Le seuil « Bonne » (65 % par défaut, valeur de la spec vérifiée) sert aussi à décider si une relique est utile à un autre perso. Les deux autres sont des valeurs par
              défaut, libres de modifier.
            </p>
            <label className="mt-5 flex items-start gap-3 text-[14px]">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-[var(--accent)]"
                checked={state.settings.crossBoxIncludeUnknownSets}
                onChange={(e) => dispatch({ type: 'setSettings', settings: { ...state.settings, crossBoxIncludeUnknownSets: e.target.checked } })}
              />
              <span>
                Quand je teste une relique, compter aussi les persos dont on ne connaît pas les sets conseillés.
                <span className="block text-ink-muted">
                  Plus prudent : évite de recycler une pièce qui pourrait leur servir. Ils sont signalés comme « set non vérifié ».{' '}
                  {unknownSetNames.length === 0 ? 'Aujourd’hui, tous tes persos ont des sets connus.' : `Aujourd’hui : ${unknownSetNames.join(', ')}.`}
                </span>
              </span>
            </label>
          </Panel>

          <Panel id="sources" className={shown('sources')} title="Provenance des données" description="D’où viennent les stats, sets, cônes et images affichés.">
            <p className="text-[14px] text-ink-muted">
              Données du jeu générées le <Num>{new Date(meta.generatedAt).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}</Num> depuis StarRailRes (stats, sets, images) et
              StarRailScore (importance des sous-stats). Images servies {meta.iconsLocal ? 'depuis ce site' : 'par jsDelivr'}.
            </p>
            <p className="mt-2 text-[14px] text-ink-muted">
              Sets conseillés : les builds vérifiés d’abord, sinon les sets que l’optimiseur de Fribbels simule pour le perso (les sets génériques qu’il ajoute à toutes ses
              simulations pour comparer sont exclus).{' '}
              {fribbelsSets.source ? (
                <>
                  Import du{' '}
                  <Num>{new Date(fribbelsSets.source.importedAt).toLocaleDateString('fr-FR', { dateStyle: 'long' })}</Num>, version{' '}
                  <a className="underline underline-offset-2 hover:text-ink" href={`${fribbelsSets.source.repository}/tree/${fribbelsSets.source.commit}`} target="_blank" rel="noopener noreferrer">
                    <Num>{fribbelsSets.source.commit.slice(0, 7)}</Num>
                  </a>
                  .
                </>
              ) : (
                'Aucun import pour l’instant.'
              )}
            </p>
            <Explain summary="Voir les fichiers sources et leurs empreintes" className="mt-3">
              <ul className="space-y-1">
                {meta.sources.map((s) => (
                  <li key={s.url} className="num break-all text-[12px]">
                    {s.url.replace('https://raw.githubusercontent.com/', '')}
                    {SEP}sha256 {s.sha256.slice(0, 12)}…
                  </li>
                ))}
              </ul>
            </Explain>
          </Panel>
        </div>
      </div>
    </div>
    </>
  );
}
