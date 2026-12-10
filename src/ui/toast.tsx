/**
 * Notifications non bloquantes avec action « Annuler ».
 * Région aria-live polite : lue par les lecteurs d'écran sans voler le focus.
 * Disparition après 7 s, suspendue tant que le pointeur ou le focus est dessus.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cx } from './components/primitives';

export interface ToastInput {
  message: string;
  tone?: 'info' | 'success' | 'error';
  /** Action d'annulation : affichée comme bouton « Annuler ». */
  undo?: () => void;
}
interface Toast extends ToastInput {
  id: number;
}

const ToastContext = createContext<((t: ToastInput) => void) | null>(null);
const DURATION_MS = 7000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);
  const push = useCallback((t: ToastInput) => {
    const id = nextId.current++;
    setToasts((ts) => [...ts.slice(-2), { ...t, id }]);
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div aria-live="polite" aria-relevant="additions" className="pointer-events-none fixed inset-x-3 bottom-3 z-50 flex flex-col items-end gap-2 sm:inset-x-auto sm:right-4 sm:bottom-4">
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} onDismiss={() => dismiss(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const h = window.setTimeout(onDismiss, DURATION_MS);
    return () => window.clearTimeout(h);
  }, [paused, onDismiss]);
  const tone = toast.tone === 'error' ? 'border-garbage/50' : toast.tone === 'success' ? 'border-valid/40' : 'border-line-strong';
  return (
    <div
      role={toast.tone === 'error' ? 'alert' : 'status'}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      // Ombre : la notification flotte au-dessus du contenu (vraie élévation, seul élément concerné avec les dialogues).
      className={cx('toast-in pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-md border bg-surface-3 px-3 py-2.5 shadow-[0_12px_32px_-12px_rgb(0_0_0/0.8)] sm:w-auto', tone)}
    >
      <p className="flex-1 text-[13px]">{toast.message}</p>
      {toast.undo && (
        <button
          type="button"
          className="min-h-9 rounded-sm px-2 text-[13px] font-semibold text-accent hover:bg-surface-2 active:bg-surface"
          onClick={() => {
            toast.undo?.();
            onDismiss();
          }}
        >
          Annuler
        </button>
      )}
      <button type="button" aria-label="Fermer la notification" className="min-h-9 min-w-9 rounded-sm text-ink-muted hover:bg-surface-2 hover:text-ink" onClick={onDismiss}>
        <span aria-hidden>×</span>
      </button>
    </div>
  );
}

export function useToast(): (t: ToastInput) => void {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast hors de <ToastProvider>');
  return ctx;
}

/** Variante sans contexte obligatoire (composants testés isolément). */
export function useToastOptional(): (t: ToastInput) => void {
  const ctx = useContext(ToastContext);
  return useMemo(() => ctx ?? (() => {}), [ctx]);
}
