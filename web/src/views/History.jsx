import { useState } from 'react';
import { listHistory, clearHistory } from '../history.js';
import { formatDate } from '../constants.js';

export default function History({ onOpen, error }) {
  const [entries, setEntries] = useState(listHistory);

  const handleClear = () => {
    if (!window.confirm('Kayıtlı tüm analizler silinsin mi?')) return;
    clearHistory();
    setEntries([]);
  };

  return (
    <>
      <p className="eyebrow">Kayıtlı sonuçlar</p>
      <h1 tabIndex={-1}>Analiz geçmişi</h1>
      <p className="lead">Daha önce tamamlanan site analizleri.</p>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}

      {entries.length === 0 ? (
        <p className="empty-state">Henüz kayıtlı analiz yok.</p>
      ) : (
        <table className="history-table">
          <thead>
            <tr>
              <th scope="col">URL</th>
              <th scope="col">Tarih</th>
              <th scope="col">Genel puan</th>
              <th scope="col">
                <span className="visually-hidden">İşlem</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.id}>
                <td data-label="URL" className="mono history-url">
                  {entry.url}
                </td>
                <td data-label="Tarih">{formatDate(entry.date)}</td>
                <td data-label="Genel puan" className="mono">
                  {entry.score}
                </td>
                <td>
                  <button type="button" className="text-button" onClick={() => onOpen(entry.id)}>
                    Raporu aç
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {entries.length > 0 && (
        <button type="button" className="text-button history-clear" onClick={handleClear}>
          Geçmişi temizle
        </button>
      )}
    </>
  );
}
