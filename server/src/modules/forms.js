import { formsScore } from '../scoring.js';

// Field purpose hints (name, id, placeholder, label) -> expected input type and autocomplete token.
const PURPOSES = [
  { pattern: /e-?posta|e-?mail/, type: 'email', autocomplete: 'email' },
  { pattern: /telefon|phone|\btel\b|gsm|cep/, type: 'tel', autocomplete: 'tel' },
  { pattern: /şifre|parola|password/, type: 'password', autocomplete: 'current-password' },
  { pattern: /\bad\b|ad soyad|isim|full.?name|first.?name|last.?name|soyad|\bname\b/, type: null, autocomplete: 'name' },
  { pattern: /adres|address|street/, type: null, autocomplete: 'street-address' },
  { pattern: /posta kodu|postal|zip/, type: null, autocomplete: 'postal-code' },
  { pattern: /kart numarası|card.?number|cc-?num/, type: null, autocomplete: 'cc-number' },
];

/**
 * Pure: problems of one field. hint is its name, id, placeholder and label text joined.
 * @param {{ type: string, hint: string, hasName: boolean, placeholderOnly: boolean, autocomplete: string }} field
 */
export function fieldProblems(field) {
  const hint = field.hint.toLocaleLowerCase('tr');
  const purpose = PURPOSES.find((p) => p.pattern.test(hint));
  return {
    unlabeled: !field.hasName,
    placeholderOnly: field.placeholderOnly,
    missingAutocomplete: Boolean(purpose) && !field.autocomplete,
    wrongType: Boolean(purpose?.type) && field.type === 'text',
  };
}

/** Runs in the browser. */
function readFormFacts() {
  /* global document, getComputedStyle */
  const skipTypes = ['hidden', 'submit', 'button', 'reset', 'image'];
  const fields = Array.from(document.querySelectorAll('input, select, textarea'))
    .filter((el) => !skipTypes.includes(el.type) && el.getBoundingClientRect().width > 0)
    .filter((el) => getComputedStyle(el).visibility !== 'hidden')
    .slice(0, 300)
    .map((el) => {
      const labelText = Array.from(el.labels ?? []).map((l) => l.textContent).join(' ').trim();
      const labelledBy = (el.getAttribute('aria-labelledby') ?? '')
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent ?? '')
        .join(' ')
        .trim();
      const name = labelText || labelledBy || el.getAttribute('aria-label') || el.title || '';
      const placeholder = el.getAttribute('placeholder') ?? '';
      return {
        type: el.type,
        hint: [el.name, el.id, placeholder, name, el.getAttribute('autocomplete')].join(' '),
        hasName: Boolean(name.trim()),
        placeholderOnly: !name.trim() && Boolean(placeholder.trim()),
        autocomplete: el.getAttribute('autocomplete') ?? '',
        required: el.required || el.getAttribute('aria-required') === 'true',
        describedBy: el.hasAttribute('aria-describedby') || el.hasAttribute('aria-errormessage'),
        noValidate: Boolean(el.form?.noValidate),
      };
    });
  return { fields, forms: document.forms.length };
}

export async function runForms({ page }) {
  const { fields, forms } = await page.evaluate(readFormFacts);
  if (fields.length === 0) return null;

  const problems = fields.map(fieldProblems);
  const count = (key) => problems.filter((p) => p[key]).length;
  // Fields that opt out of native validation and expose no error text association leave users without feedback.
  const noErrorFeedback = fields.filter((f) => f.required && f.noValidate && !f.describedBy).length;
  const metrics = {
    fields: fields.length,
    unlabeled: count('unlabeled'),
    missingAutocomplete: count('missingAutocomplete'),
    wrongType: count('wrongType'),
    noErrorFeedback,
  };

  const findings = [];
  if (metrics.unlabeled > 0) {
    const placeholderOnly = count('placeholderOnly');
    findings.push({
      severity: 'serious',
      title: `Etiketi olmayan alan (${metrics.unlabeled})`,
      recommendation: placeholderOnly
        ? `${placeholderOnly} alan yalnızca placeholder ile anlatılıyor; yazmaya başlayınca kaybolur. Görünür bir <label> ekleyin.`
        : 'Her alana for/id ile bağlı görünür bir <label> ekleyin.',
    });
  }
  if (noErrorFeedback > 0) {
    findings.push({
      severity: 'moderate',
      title: `Hata mesajı bağlanmamış zorunlu alan (${noErrorFeedback})`,
      recommendation: 'Tarayıcı doğrulaması kapalıysa hata metnini aria-describedby ile alana bağlayın ve aria-invalid kullanın.',
    });
  }
  if (metrics.missingAutocomplete > 0) {
    findings.push({
      severity: 'moderate',
      title: `autocomplete eksik kişisel bilgi alanı (${metrics.missingAutocomplete})`,
      recommendation: 'Ad, e-posta, telefon, adres gibi alanlara uygun autocomplete değeri verin (WCAG 1.3.5).',
    });
  }
  if (metrics.wrongType > 0) {
    findings.push({
      severity: 'minor',
      title: `Yanlış giriş türü (${metrics.wrongType})`,
      recommendation: 'E-posta için type="email", telefon için type="tel" kullanın; mobilde doğru klavye açılır.',
    });
  }

  return {
    score: formsScore(metrics),
    measurements: [
      ['Form sayısı', forms],
      ['Alan sayısı', metrics.fields],
      ['Etiketsiz alan', metrics.unlabeled],
      ['autocomplete eksik', metrics.missingAutocomplete],
      ['Yanlış giriş türü', metrics.wrongType],
      ['Hata mesajı bağlanmamış', noErrorFeedback],
    ],
    findings,
  };
}

export const formsModule = { id: 'forms', run: runForms };
