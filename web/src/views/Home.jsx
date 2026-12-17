import { useState } from 'react';
import { HOW_IT_WORKS, INVALID_URL_MESSAGE } from '../constants.js';

export default function Home({ onSubmit, onCriteria, error, busy }) {
  const [url, setUrl] = useState('');
  const [target, setTarget] = useState('');
  const [emptyError, setEmptyError] = useState(false);
  const message = emptyError ? INVALID_URL_MESSAGE : error;

  const handleSubmit = (event) => {
    event.preventDefault();
    const trimmed = url.trim();
    setEmptyError(!trimmed);
    if (trimmed) onSubmit(trimmed, target.trim());
  };

  return (
    <>
      <p className="eyebrow">Web sitesi kalite analizi</p>
      <h1 className="hero-title" tabIndex={-1}>
        Bir web sitesinin kullanıcı deneyimini ölçün.
      </h1>
      <p className="lead">
        UXray siteyi gerçek bir tarayıcıda açar; erişilebilirlik, performans, mobil kullanım, formlar, görsel
        düzen ve hataları ölçüp 0 ile 100 arasında puanlar ve her bulgu için bir düzeltme önerisi verir.
      </p>

      <form className="analyze-form" onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label htmlFor="url">Web sitesi URL&apos;si</label>
          <input
            id="url"
            className="mono"
            inputMode="url"
            autoComplete="url"
            spellCheck={false}
            required
            placeholder="https://ornek.com"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            aria-invalid={message ? true : undefined}
            aria-describedby="url-error"
          />
          <p id="url-error" className="field-error" role="alert">
            {message}
          </p>
        </div>
        <div className="field">
          <label htmlFor="target">
            Hedef sayfa <span className="optional">(isteğe bağlı)</span>
          </label>
          <input
            id="target"
            placeholder="Örneğin, iletişim"
            value={target}
            onChange={(event) => setTarget(event.target.value)}
          />
        </div>
        <button type="submit" className="primary-button" disabled={busy}>
          Analiz et
        </button>
      </form>

      <section className="how-it-works" aria-labelledby="steps-title">
        <h2 id="steps-title" className="visually-hidden">
          Nasıl çalışır
        </h2>
        <ol>
          {HOW_IT_WORKS.map(([title, text], index) => (
            <li key={title}>
              <span className="mono measure-index">{String(index + 1).padStart(2, '0')}</span>
              <strong>{title}</strong>
              <span className="measure-summary">{text}</span>
            </li>
          ))}
        </ol>
        <p className="how-it-works-link">
          Hangi kurallara göre puanlandığını görmek için{' '}
          <button type="button" className="text-button inline-button" onClick={onCriteria}>
            Puanlama ölçütleri
          </button>
          .
        </p>
      </section>
    </>
  );
}
