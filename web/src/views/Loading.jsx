import ScoreBar from '../components/ScoreBar.jsx';
import { SECTIONS, STATUS_LABELS } from '../constants.js';

const STEP_LABELS = Object.fromEntries(SECTIONS.map((s) => [s.id, s.step]));

const hostname = (url) => {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
};

export default function Loading({ url, target, steps, error, onHome }) {
  // The server sends steps in execution order; before the first poll fall back to the report order.
  const ids = steps ? Object.keys(steps) : SECTIONS.map((s) => s.id).filter((id) => id !== 'navigation' || target);
  const finished = ids.filter((id) => ['done', 'failed', 'skipped'].includes(steps?.[id])).length;

  if (error) {
    return (
      <div className="compact-page">
        <p className="eyebrow">{hostname(url)}</p>
        <h1 tabIndex={-1}>Analiz tamamlanamadı</h1>
        <p className="lead">{error}</p>
        <button type="button" className="primary-button" onClick={onHome}>
          Ana sayfaya dön
        </button>
      </div>
    );
  }

  return (
    <div className="compact-page">
      <p className="eyebrow">{hostname(url)}</p>
      <h1 id="loading-title" tabIndex={-1}>
        Site analiz ediliyor
      </h1>
      <p className="lead">Bu işlem birkaç saniye sürebilir.</p>
      <p className="mono progress-count">
        {finished} / {ids.length} adım tamamlandı
      </p>
      <ScoreBar score={Math.round((finished / ids.length) * 100)} label="Analiz ilerlemesi" />
      <ol className="status-list" aria-live="polite" aria-labelledby="loading-title">
        {ids.map((id) => {
          const status = steps?.[id] ?? 'waiting';
          return (
            <li key={id} className={status === 'running' ? 'is-running' : undefined}>
              <span>{STEP_LABELS[id]}</span>
              <span className="mono">{STATUS_LABELS[status]}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
