import { Component, type ReactNode } from 'react';
import { LangContext, defaultLang, useT } from '../../i18n.ts';
import { loadLook } from '../../storage.ts';
import { Empty } from './controls.tsx';

const REPO = import.meta.env.VITE_CONFIG_REPO as string | undefined;

/** Keeps a screen as it is while nobody can see it, and catches it up when they can: hidden tabs cost nothing during a search. */
export class Still extends Component<{ when: boolean; children: ReactNode }> {
  shouldComponentUpdate(next: { when: boolean }) {
    return !next.when;
  }
  render() {
    return this.props.children;
  }
}

/** A problem in one screen shows this instead of a blank app. Nothing saved is touched. */
export class ErrorBoundary extends Component<{ children: ReactNode; onReset?: () => void }, { error?: Error }> {
  state: { error?: Error } = {};

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const again = () => {
      this.props.onReset?.();
      this.setState({ error: undefined });
    };
    return (
      <LangContext.Provider value={loadLook().lang ?? defaultLang()}>
        <Crash error={error} onAgain={again} />
      </LangContext.Provider>
    );
  }
}

function Crash({ error, onAgain }: { error: Error; onAgain: () => void }) {
  const t = useT();
  const body = `**What I was doing:**\n\n\n**Error:** ${error.message}\n\n\`\`\`\n${(error.stack ?? '').split('\n').slice(0, 8).join('\n')}\n\`\`\``;
  return (
    <div className="crash" role="alert">
      <Empty art="wrench" title={t('crash.title')} text={t('crash.text')}>
        <button className="btn" onClick={onAgain}>
          {t('do.retry')}
        </button>
        <button className="btn soft" onClick={() => window.location.reload()}>
          {t('crash.reload')}
        </button>
        {REPO && (
          <a className="textbtn" href={`https://github.com/${REPO}/issues/new?title=${encodeURIComponent(`App error: ${error.message.slice(0, 80)}`)}&body=${encodeURIComponent(body)}`} target="_blank" rel="noreferrer">
            {t('crash.report')}
          </a>
        )}
      </Empty>
    </div>
  );
}
