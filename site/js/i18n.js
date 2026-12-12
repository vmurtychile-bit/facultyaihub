// Language preference shared by the account and admin pages (Spanish / English).

const KEY = 'fah-lang';

export function getLang() {
  const saved = localStorage.getItem(KEY);
  if (saved === 'es' || saved === 'en') return saved;
  return (navigator.language || '').toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function setLang(lang) {
  localStorage.setItem(KEY, lang);
}

/** Returns a translate function for a { en: {...}, es: {...} } dictionary. */
export function translator(dict) {
  return (key) => dict[getLang()][key] ?? dict.en[key] ?? key;
}
