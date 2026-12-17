import { useEffect, useState } from 'react';
import { fetchCriteria } from '../api.js';
import { SECTIONS } from '../constants.js';

const formatRule = (rule) => {
  if (rule.score !== undefined) return `Puan ${rule.score}`;
  if (rule.each !== undefined) {
    return rule.cap === undefined ? `-${rule.each} / adet` : `-${rule.each} / adet, en fazla -${rule.cap}`;
  }
  return `-${rule.penalty}`;
};

export default function Criteria() {
  const [criteria, setCriteria] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchCriteria().then(setCriteria, (err) => setError(err.message));
  }, []);

  const totalWeight = criteria ? Object.values(criteria.weights).reduce((a, b) => a + b, 0) : 0;

  return (
    <>
      <p className="eyebrow">Nasıl puanlıyoruz</p>
      <h1 tabIndex={-1}>Puanlama ölçütleri</h1>
      <p className="lead">
        Her bölüm 100 puandan başlar ve aşağıdaki durumlar için puan düşülür; puan 0&apos;ın altına inmez.
        Değerler doğrudan analiz kodundan okunur.
      </p>

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {!criteria && !error && <p className="empty-state">Ölçütler yükleniyor.</p>}

      {criteria && (
        <div className="criteria">
          <section className="criteria-section" aria-labelledby="criteria-overall">
            <h2 id="criteria-overall">Genel puan</h2>
            <p className="section-description">
              Genel puan, çalışan bölümlerin ağırlıklı ortalamasıdır. Hedef sayfa girilmediği için navigasyon
              ölçülmezse veya sayfada form yoksa, o bölümün ağırlığı diğerlerine oranla dağıtılır. Generic
              Design Score bilgi amaçlıdır ve genel puana katılmaz.
            </p>
            <table className="metrics-table criteria-table">
              <caption className="visually-hidden">Bölüm ağırlıkları</caption>
              <thead>
                <tr>
                  <th scope="col">Bölüm</th>
                  <th scope="col">Ağırlık</th>
                </tr>
              </thead>
              <tbody>
                {SECTIONS.filter((s) => criteria.weights[s.id]).map((s) => (
                  <tr key={s.id}>
                    <th scope="row">{s.title}</th>
                    <td className="mono">%{Math.round((criteria.weights[s.id] / totalWeight) * 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {SECTIONS.filter((s) => criteria.rules[s.id]).map((s) => (
            <section key={s.id} className="criteria-section" aria-labelledby={`criteria-${s.id}`}>
              <h2 id={`criteria-${s.id}`}>{s.title}</h2>
              <p className="section-description">{s.description}</p>
              <table className="metrics-table criteria-table">
                <caption className="visually-hidden">{s.title} ölçütleri</caption>
                <thead>
                  <tr>
                    <th scope="col">Durum</th>
                    <th scope="col">{s.id === 'navigation' ? 'Puan' : 'Puan etkisi'}</th>
                  </tr>
                </thead>
                <tbody>
                  {criteria.rules[s.id].map((rule) => (
                    <tr key={rule.key}>
                      <th scope="row">{rule.label}</th>
                      <td className="mono">{formatRule(rule)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}

          <section className="criteria-section" aria-labelledby="criteria-generic">
            <h2 id="criteria-generic">Generic Design Score</h2>
            <p className="section-description">
              Her sinyal 0 ile 1 arasına normalize edilir ve ağırlığıyla toplanır. Yüksek puan, şablon benzeri
              kalıpların daha çok olduğunu gösterir; sitenin yapay zekâ ile yapıldığını kanıtlamaz.
            </p>
            <table className="metrics-table criteria-table">
              <caption className="visually-hidden">Generic Design Score sinyalleri</caption>
              <thead>
                <tr>
                  <th scope="col">Sinyal</th>
                  <th scope="col">Ağırlık</th>
                </tr>
              </thead>
              <tbody>
                {criteria.generic.map((g) => (
                  <tr key={g.key}>
                    <th scope="row">{g.label}</th>
                    <td className="mono">%{Math.round(g.weight * 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}
    </>
  );
}
