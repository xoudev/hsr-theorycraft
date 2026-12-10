/**
 * Dernier filet : aucune stack trace n'est affichée à l'écran (log console uniquement).
 * Les erreurs de données générées (GameDataError) ont un message actionnable.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  message: string | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { message: null };

  static getDerivedStateFromError(error: unknown): State {
    const isData = error instanceof Error && error.name === 'GameDataError';
    return { message: isData ? error.message : 'Une erreur inattendue a interrompu l\'affichage. Tes données locales ne sont pas affectées.' };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('[ui] erreur de rendu', error, info.componentStack);
  }

  override render() {
    if (this.state.message === null) return this.props.children;
    return (
      <div role="alert" className="mx-auto mt-24 max-w-lg rounded-md border border-line bg-surface p-6">
        <h1 className="text-base font-semibold text-garbage-ink">Affichage interrompu</h1>
        <p className="mt-2 text-ink-muted">{this.state.message}</p>
        <button type="button" className="mt-4 rounded-sm border border-line px-3 py-1.5 hover:border-line-strong" onClick={() => this.setState({ message: null })}>
          Réessayer
        </button>
      </div>
    );
  }
}
