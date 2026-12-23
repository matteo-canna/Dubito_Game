import { EN } from './i18nEn.js';

/**
 * L'italiano è la lingua di partenza: ogni testo è anche la chiave del dizionario inglese.
 * I messaggi del server arrivano in italiano: `tServer` li traduce, anche quando contengono nomi e numeri.
 */
const KEY = 'dubito_lang';
export const LANGUAGES = [{ value: 'it', label: 'Italiano' }, { value: 'en', label: 'English' }];

function initialLang() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'it' || saved === 'en') return saved;
  } catch { /* memoria non disponibile */ }
  return typeof navigator !== 'undefined' && /^(?!it)/i.test(navigator.language || 'it') ? 'en' : 'it';
}

let lang = initialLang();

export const getLang = () => lang;
export function setLang(next) {
  lang = next === 'en' ? 'en' : 'it';
  try { localStorage.setItem(KEY, lang); } catch { /* memoria non disponibile */ }
}

const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (all, k) => (vars && k in vars ? String(vars[k]) : all));

export function t(text, vars) {
  return fill(lang === 'en' ? EN[text] ?? text : text, vars);
}

let patterns = null;
export function tServer(text) {
  if (lang === 'it' || !text) return text;
  if (EN[text]) return EN[text];
  // prima le frasi più precise: «{n} dadi da {face}» non deve inghiottire «Devi superare la puntata: …»
  const words = (k) => k.replace(/\{\w+\}/g, '').length;
  patterns ??= Object.keys(EN).filter((k) => k.includes('{')).sort((a, b) => words(b) - words(a)).map((k) => {
    const names = [];
    const source = k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\w+)\}/g, (_, n) => { names.push(n); return '(.+?)'; });
    return { key: k, names, re: new RegExp(`^${source}$`, 'u') };
  });
  for (const { key, names, re } of patterns) {
    const m = text.match(re);
    if (m) return fill(EN[key], Object.fromEntries(names.map((n, i) => [n, m[i + 1]])));
  }
  return text;
}
