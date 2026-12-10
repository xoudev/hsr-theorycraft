/**
 * Import (vitrine UID via proxy local, collage JSON), export / import du compte, réglages, provenance des données.
 * Toute entrée externe est bornée en taille, parsée dans un try/catch puis validée par Zod.
 */
import { useRef, useState } from 'react';
import { ACCOUNT } from '../../data/box';
import { meta, relicPieces } from '../../data/gameData';
import { createMihomoAdapter } from '../../import/mihomoAdapter';
import { ImportError, type ImportResult } from '../../import/ImportAdapter';
import { parseAccountExport, serializeAccount } from '../../import/nativeAdapter';
import { useAccount, emptyAccount } from '../../store/AccountStore';
import { MAX_IMPORT_BYTES, SettingsSchema } from '../../store/schemas';
import { Button, Label, Num, Panel } from '../components/primitives';
import { useToast } from '../toast';

const mihomo = createMihomoAdapter((id) => relicPieces[id]?.slot);
const FETCH_TIMEOUT_MS = 20_000;

function safeJsonParse(text: string): unknown {
  if (text.length > MAX_IMPORT_BYTES) throw new ImportError('Contenu trop volumineux (3 Mo max).');
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ImportError('JSON invalide.');
  }
}

export function DataView() {
  const { state, dispatch } = useAccount();
  const [uid, setUid] = useState(state.uid || ACCOUNT.uid);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [pasted, setPasted] = useState('');
  const [lastResult, setLastResult] = useState<ImportResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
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
      if (!res.ok) throw new ImportError(res.status === 404 ? 'Proxy local absent (build statique) ou UID introuvable. Utilise le collage JSON.' : `L'API a répondu ${res.status}.`);
      const text = await res.text();
      applyMihomo(safeJsonParse(text));
    } catch (err) {
      console.error('[import] synchro UID', err);
      setMessage({
        tone: 'err',
        text: err instanceof ImportError ? err.message : err instanceof DOMException && err.name === 'AbortError' ? 'Délai dépassé : réessaie ou colle le JSON.' : 'Synchronisation impossible. Utilise le collage JSON en secours.',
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
    else setMessage({ tone: 'err', text: 'Seuils incohérents : Transition ≤ Solide ≤ God Roll.' });
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-[30px] leading-tight font-bold">Import, export & réglages</h1>
      </header>

      {message && (
        <div role={message.tone === 'err' ? 'alert' : 'status'} className={`rounded-sm border px-3 py-2 ${message.tone === 'err' ? 'border-garbage/50 bg-garbage/10 text-garbage-ink' : 'border-valid/50 bg-valid/10 text-valid'}`}>
          {message.text}
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Synchroniser la vitrine en jeu">
          <p className="mb-3 text-[13px] text-ink-muted">
            Récupère les 8 personnages exposés via l'API publique Mihomo (proxy local en dev/preview). Fusion en cache : seuls ces personnages sont mis à jour.
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <Label htmlFor="uid">UID</Label>
              <input id="uid" inputMode="numeric" className="field num w-40" value={uid} onChange={(e) => setUid(e.target.value.replace(/\D/g, '').slice(0, 10))} />
            </div>
            <Button variant="primary" onClick={() => void syncUid()} disabled={busy}>
              {busy ? 'Synchronisation…' : 'Synchroniser'}
            </Button>
          </div>
          {state.lastSync && (
            <p className="mt-2 text-[12px] text-ink-faint">
              Dernière synchro <Num>{state.lastSync.at.slice(0, 16).replace('T', ' ')}</Num> · {state.lastSync.profileIds.length} perso(s)
            </p>
          )}
          {lastResult && (lastResult.skipped.length > 0 || lastResult.warnings.length > 0) && (
            <ul className="mt-2 space-y-0.5 text-[12px] text-transition">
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

          <div className="mt-5 border-t border-line pt-4">
            <Label htmlFor="paste">Secours : colle la réponse JSON de sr_info_parsed</Label>
            <textarea
              id="paste"
              rows={4}
              className="field num w-full text-[12px]"
              placeholder='{"player": {...}, "characters": [...]}'
              value={pasted}
              onChange={(e) => setPasted(e.target.value.slice(0, MAX_IMPORT_BYTES))}
            />
            <Button className="mt-2" onClick={importPasted} disabled={pasted.trim().length === 0}>
              Importer le JSON collé
            </Button>
          </div>
        </Panel>

        <Panel title="Compte (localStorage)">
          <p className="mb-3 text-[13px] text-ink-muted">
            <Num>{Object.keys(state.characters).length}</Num> personnage(s) renseigné(s), <Num>{Object.keys(state.customBuilds).length}</Num> build(s) CUSTOM.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={exportAccount}>Exporter en JSON</Button>
            <Button onClick={() => fileRef.current?.click()}>Importer un export</Button>
            <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => e.target.files?.[0] && void importAccount(e.target.files[0])} />
            <Button
              onClick={() => {
                dispatch({ type: 'loadDemo' });
                toast({ message: 'Démo chargée (Castorice et La Grande Herta), sans écraser tes persos existants.', tone: 'success' });
              }}
            >
              Charger la démo (2 persos)
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (!window.confirm('Effacer toutes les données locales (personnages + builds CUSTOM) ? Exporte d\'abord si besoin.')) return;
                const before = state;
                dispatch({ type: 'replace', state: emptyAccount() });
                toast({ message: 'Données locales effacées.', undo: undoTo(before) });
              }}
            >
              Tout effacer
            </Button>
          </div>
        </Panel>

        <Panel title="Seuils de verdict">
          <p className="mb-3 text-[13px] text-ink-muted">
            65 % (Solide) vient de la spec et sert aussi au scan cross-box. 40 % et 85 % sont des valeurs par défaut ajustables.
          </p>
          <div className="grid grid-cols-3 gap-3">
            {(
              [
                ['transition', 'Transition ≥'],
                ['solid', 'Solide ≥'],
                ['godRoll', 'God Roll ≥'],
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
          <label className="mt-4 flex items-start gap-2 text-[13px]">
            <input
              type="checkbox"
              className="mt-1"
              checked={state.settings.crossBoxIncludeUnknownSets}
              onChange={(e) => dispatch({ type: 'setSettings', settings: { ...state.settings, crossBoxIncludeUnknownSets: e.target.checked } })}
            />
            <span>
              Inclure dans le scan cross-box les personnages sans sets définis (prudent : évite de recycler une pièce potentiellement utile ; ils sont marqués « set non vérifié »).
            </span>
          </label>
        </Panel>

        <Panel title="Provenance des données de jeu">
          <p className="text-[13px] text-ink-muted">
            Générées le <Num>{meta.generatedAt.slice(0, 16).replace('T', ' ')}</Num> par <code className="num">npm run sync-data</code>. Icônes : {meta.iconsLocal ? 'locales' : 'jsDelivr (StarRailRes)'}.
          </p>
          <ul className="mt-2 space-y-1 text-[11px]">
            {meta.sources.map((s) => (
              <li key={s.url} className="num break-all text-ink-faint">
                {s.url.replace('https://raw.githubusercontent.com/', '')} · sha256 {s.sha256.slice(0, 12)}…
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
