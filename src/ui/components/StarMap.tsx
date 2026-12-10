/**
 * Carte stellaire de la box (WebGL, three.js), chargée à la demande (React.lazy) pour ne pas
 * alourdir le bundle principal.
 *
 * Visualisation de données, pas un décor :
 *  - 1 anneau = 1 Voie (de l'intérieur vers l'extérieur, ordre PATH_IDS) ;
 *  - 1 étoile = 1 profil de la box ; couleur = statut (mêmes couleurs que partout dans l'app),
 *    taille = rareté, éclat du halo = complétion ;
 *  - survol = nom + statut, clic = fiche du perso.
 * Accessibilité : la carte est un raccourci visuel ; la grille en dessous porte la même
 * information au clavier et au lecteur d'écran (canvas aria-hidden + résumé texte).
 * Mouvement : rotation lente coupée par le bouton Pause, et jamais lancée sous prefers-reduced-motion.
 * Le rendu s'arrête quand la carte sort de l'écran ou que l'onglet est caché.
 */
import { useEffect, useRef, useState } from 'react';
import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  Color,
  Group,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Texture,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PATH_IDS, type PathId } from '../../data/generatedSchema';
import { pathIconUrl } from '../../data/gameData';
import { useInView, useReducedMotion } from '../hooks';

export interface StarEntry {
  id: string;
  name: string;
  path: PathId;
  rarity: number;
  statusLabel: string;
  color: string;
  completion: number | null;
}

const RING_BASE = 1.15;
const RING_STEP = 0.52;
const ROTATION_SPEED = 0.06; // rad/s : un tour en ~105 s

/** Halo radial généré localement (aucun asset externe). */
function makeGlowTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,0.9)');
    grd.addColorStop(0.25, 'rgba(255,255,255,0.35)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export default function StarMap({ entries, onSelect, paused }: { entries: StarEntry[]; onSelect: (id: string) => void; paused: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [hover, setHover] = useState<{ entry: StarEntry; x: number; y: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const reduced = useReducedMotion();
  const visible = useInView(host, '100px');

  // Valeurs lues dans la boucle de rendu sans reconstruire la scène.
  const live = useRef({ rotate: !paused && !reduced, visible: true, onSelect });
  useEffect(() => {
    live.current.rotate = !paused && !reduced;
    live.current.visible = visible;
    live.current.onSelect = onSelect;
  }, [paused, reduced, visible, onSelect]);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    setHost(el);

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.domElement.setAttribute('aria-hidden', 'true');
    renderer.domElement.style.display = 'block';
    el.appendChild(renderer.domElement);

    const scene = new Scene();
    const camera = new PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, 5.6, 8.4);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableZoom = false; // la molette reste au défilement de la page
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.minPolarAngle = 0.35;
    controls.maxPolarAngle = 1.35;

    const world = new Group();
    scene.add(world);
    const disposables: { dispose: () => void }[] = [];
    const glowTex = makeGlowTexture();
    disposables.push(glowTex);

    // Anneaux (une Voie chacun).
    const ringMat = new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.1 });
    disposables.push(ringMat);
    const loader = new TextureLoader();
    loader.setCrossOrigin('anonymous');
    PATH_IDS.forEach((path, i) => {
      const r = RING_BASE + i * RING_STEP;
      const pts: Vector3[] = [];
      for (let k = 0; k < 128; k++) {
        const a = (k / 128) * Math.PI * 2;
        pts.push(new Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
      }
      const geo = new BufferGeometry().setFromPoints(pts);
      disposables.push(geo);
      world.add(new LineLoop(geo, ringMat));
      // Icône officielle de la Voie posée sur son anneau (si l'image est disponible).
      const url = pathIconUrl(path);
      if (url) {
        loader.load(
          url,
          (tex: Texture) => {
            tex.colorSpace = SRGBColorSpace;
            const m = new SpriteMaterial({ map: tex, transparent: true, opacity: 0.55, depthWrite: false });
            const s = new Sprite(m);
            const a = -Math.PI / 2 - 0.35 - i * 0.09;
            s.position.set(Math.cos(a) * r, 0.02, Math.sin(a) * r);
            s.scale.setScalar(0.3);
            world.add(s);
            disposables.push(tex, m);
          },
          undefined,
          () => {
            // Icône indisponible (CDN bloqué) : l'anneau reste lisible via la légende.
          },
        );
      }
    });

    // Cœur doré = le compte (la seule touche d'accent de la scène).
    const coreGeo = new SphereGeometry(0.16, 24, 16);
    const coreMat = new MeshBasicMaterial({ color: new Color('#d4af6a') });
    disposables.push(coreGeo, coreMat);
    world.add(new Mesh(coreGeo, coreMat));

    // Étoiles.
    const starGeo = new SphereGeometry(1, 16, 12);
    disposables.push(starGeo);
    const pickables: Mesh[] = [];
    const byPath = new Map<PathId, StarEntry[]>();
    for (const e of entries) byPath.set(e.path, [...(byPath.get(e.path) ?? []), e]);
    PATH_IDS.forEach((path, i) => {
      const list = byPath.get(path) ?? [];
      const r = RING_BASE + i * RING_STEP;
      list.forEach((entry, k) => {
        const a = (k / Math.max(1, list.length)) * Math.PI * 2 + i * 0.7;
        const color = new Color(entry.color);
        const mat = new MeshBasicMaterial({ color });
        disposables.push(mat);
        const star = new Mesh(starGeo, mat);
        star.scale.setScalar(entry.rarity === 5 ? 0.085 : 0.062);
        star.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
        star.userData = { entry };
        world.add(star);
        pickables.push(star);
        const glowMat = new SpriteMaterial({
          map: glowTex,
          color,
          transparent: true,
          opacity: 0.25 + 0.55 * (entry.completion ?? 0),
          blending: AdditiveBlending,
          depthWrite: false,
        });
        disposables.push(glowMat);
        const glow = new Sprite(glowMat);
        glow.scale.setScalar(entry.rarity === 5 ? 0.62 : 0.46);
        glow.position.copy(star.position);
        world.add(glow);
      });
    });

    // Survol / clic.
    const raycaster = new Raycaster();
    const pointer = new Vector2();
    let hovered: StarEntry | null = null;
    let downAt = { x: 0, y: 0 };
    const pick = (ev: PointerEvent): StarEntry | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      // Rayon de capture élargi : les étoiles sont petites.
      const hit = raycaster.intersectObjects(pickables, false)[0] ?? null;
      if (hit) return (hit.object.userData as { entry: StarEntry }).entry;
      let best: { e: StarEntry; d: number } | null = null;
      for (const m of pickables) {
        const p = m.getWorldPosition(new Vector3()).project(camera);
        const d = Math.hypot(((p.x - pointer.x) * rect.width) / 2, ((p.y - pointer.y) * rect.height) / 2);
        if (d < 14 && (!best || d < best.d)) best = { e: (m.userData as { entry: StarEntry }).entry, d };
      }
      return best?.e ?? null;
    };
    const onMove = (ev: PointerEvent) => {
      const e = pick(ev);
      hovered = e;
      renderer.domElement.style.cursor = e ? 'pointer' : 'grab';
      const rect = el.getBoundingClientRect();
      setHover(e ? { entry: e, x: ev.clientX - rect.left, y: ev.clientY - rect.top } : null);
    };
    const onDown = (ev: PointerEvent) => {
      downAt = { x: ev.clientX, y: ev.clientY };
    };
    const onUp = (ev: PointerEvent) => {
      // Un glisser (rotation de la caméra) n'est pas un clic.
      if (Math.hypot(ev.clientX - downAt.x, ev.clientY - downAt.y) > 5) return;
      const e = pick(ev);
      if (e) live.current.onSelect(e.id);
    };
    const onLeave = () => {
      hovered = null;
      setHover(null);
    };
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('pointerleave', onLeave);

    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w === 0 || h === 0) return;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = `${w}px`;
      renderer.domElement.style.height = `${h}px`;
      camera.aspect = w / h;
      // Recule la caméra sur les formats étroits pour garder tous les anneaux dans le cadre.
      const dist = w / h < 1.2 ? 11.5 : 8.4 + Math.max(0, 1.6 - w / h) * 3;
      camera.position.setLength(dist);
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!live.current.visible || document.hidden) return;
      if (live.current.rotate && !hovered) world.rotation.y += ROTATION_SPEED * dt;
      controls.update();
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointerleave', onLeave);
      controls.dispose();
      for (const d of disposables) d.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [entries]);

  if (failed) {
    return <p className="flex h-full items-center justify-center px-6 text-center text-ink-muted">WebGL indisponible dans ce navigateur : la carte 3D est désactivée. La grille ci-dessous contient les mêmes informations.</p>;
  }

  return (
    <div ref={hostRef} className="relative h-full w-full touch-pan-y">
      {hover && (
        <div
          aria-hidden
          data-starmap-tip
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[calc(100%+12px)] rounded-sm border border-line-strong bg-surface-3 px-2 py-1 text-[12px] whitespace-nowrap"
          style={{ left: hover.x, top: hover.y }}
        >
          <span className="font-semibold">{hover.entry.name}</span>
          <span className="text-ink-muted"> · {hover.entry.statusLabel}</span>
          {hover.entry.completion !== null && <span className="num text-ink-muted"> · {Math.round(hover.entry.completion * 100)}%</span>}
        </div>
      )}
    </div>
  );
}
