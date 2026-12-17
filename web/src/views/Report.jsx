import ScoreBar from '../components/ScoreBar.jsx';
import { SECTIONS, SEVERITY_LABELS, SEVERITY_ORDER, formatDate } from '../constants.js';

function ReportSection({ section, meta, index }) {
  const headingId = `section-${section.id}`;
  const hasScore = typeof section.score === 'number';

  return (
    <section className="report-section" aria-labelledby={headingId}>
      <div className="section-head">
        <span className="mono section-index">{String(index + 1).padStart(2, '0')}</span>
        <div>
          <h2 id={headingId}>{meta.title}</h2>
          <p className="section-description">{meta.description}</p>
        </div>
        <div className="section-score">
          {hasScore ? (
            <>
              <span className="section-score-value mono">{section.score}</span>
              <ScoreBar score={section.score} label={`${meta.title} puanı`} />
            </>
          ) : (
            <span className="mono">Analiz edilemedi</span>
          )}
        </div>
      </div>

      {(section.measurements.length > 0 || section.findings.length > 0) && (
        <div className="report-grid">
          <table className="metrics-table">
            <caption className="visually-hidden">{meta.title} ölçümleri</caption>
            <tbody>
              {section.measurements.map(([label, value]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td className="mono">{value}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {section.findings.length > 0 ? (
            <ul className="findings-list">
              {section.findings.map((finding, i) => (
                <li key={i}>
                  <span className="severity">
                    <span className={`severity-marker severity-${finding.severity}`} aria-hidden="true" />
                    {SEVERITY_LABELS[finding.severity]}
                  </span>
                  <strong>{finding.title}</strong>
                  <p>{finding.recommendation}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="findings-empty">Bulgu yok.</p>
          )}
        </div>
      )}
    </section>
  );
}

const TOP_FINDINGS = 8;

/** One A4 page: overall score, every section score and the most severe findings. Shown only in print. */
function PrintSummary({ report, sections }) {
  const top = sections
    .flatMap(({ meta, section }) => section.findings.map((f) => ({ ...f, sectionTitle: meta.title })))
    .sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity))
    .slice(0, TOP_FINDINGS);

  return (
    <div className="print-summary">
      <div className="print-head">
        <div>
          <p className="eyebrow mono report-url">{report.url}</p>
          <p className="print-title">UXray kalite raporu</p>
          <p>{formatDate(report.analyzedAt)}</p>
        </div>
        <p className="print-overall">
          <span className="mono">{report.overallScore}</span>
          <span className="mono">/100</span>
        </p>
      </div>

      <table className="print-table">
        <thead>
          <tr>
            <th scope="col">Bölüm</th>
            <th scope="col">Puan</th>
            <th scope="col">Bulgu</th>
          </tr>
        </thead>
        <tbody>
          {sections.map(({ meta, section }) => (
            <tr key={meta.id}>
              <th scope="row">{meta.title}</th>
              <td className="mono">{section.score ?? 'Analiz edilemedi'}</td>
              <td className="mono">{section.findings.length}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="print-subtitle">Öne çıkan bulgular</p>
      {top.length === 0 ? (
        <p>Bulgu yok.</p>
      ) : (
        <ol className="print-findings">
          {top.map((f, i) => (
            <li key={i}>
              <span className="mono">{SEVERITY_LABELS[f.severity]}</span> · {f.sectionTitle}: {f.title}
            </li>
          ))}
        </ol>
      )}
      <p className="print-note">
        Generic Design Score genel puana dahil değildir. Puanların nasıl hesaplandığı UXray &quot;Puanlama
        ölçütleri&quot; sayfasında açıklanır.
      </p>
    </div>
  );
}

/** All section scores at a glance; each row jumps to its section. */
function ScoreOverview({ sections }) {
  return (
    <nav className="score-overview" aria-label="Bölüm puanları">
      <ul>
        {sections.map(({ meta, section }) => (
          <li key={meta.id}>
            <a href={`#section-${meta.id}`}>{meta.title}</a>
            <span className="mono">{section.score ?? '-'}</span>
            <ScoreBar score={section.score ?? 0} label={`${meta.title} puanı`} />
            <span className="mono overview-findings">{section.findings.length} bulgu</span>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default function Report({ report, onCriteria, onNew }) {
  const byId = Object.fromEntries(report.sections.map((s) => [s.id, s]));
  const sections = SECTIONS.filter((meta) => byId[meta.id]).map((meta) => ({ meta, section: byId[meta.id] }));

  return (
    <>
      <div className="report-summary">
        <div>
          <p className="eyebrow mono report-url">{report.url}</p>
          <h1 tabIndex={-1}>Kalite raporu</h1>
          <p>{formatDate(report.analyzedAt)} tarihinde analiz edildi.</p>
        </div>
        <div className="overall-score">
          <span>Genel puan</span>
          <p>
            <span className="hero-score mono">{report.overallScore}</span>
            <span className="mono">/100</span>
          </p>
        </div>
      </div>

      <div className="report-actions">
        <button type="button" className="primary-button" onClick={() => window.print()}>
          PDF indir
        </button>
        <button type="button" className="text-button" onClick={onNew}>
          Yeni analiz
        </button>
        <button type="button" className="text-button" onClick={onCriteria}>
          Puanlama ölçütleri
        </button>
      </div>

      <ScoreOverview sections={sections} />

      <div className="report-sections">
        {sections.map(({ meta, section }, index) => (
          <ReportSection key={meta.id} section={section} meta={meta} index={index} />
        ))}
      </div>

      <PrintSummary report={report} sections={sections} />
    </>
  );
}
