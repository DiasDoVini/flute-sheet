/**
 * Camada de i18n: inglês é o idioma padrão, português do Brasil é opcional.
 * O idioma escolhido fica em localStorage. Trocar de idioma recarrega a página
 * (veja main.ts), então os módulos podem ler `getLang()` na hora de montar texto.
 */
import en from './locales/en';
import ptBR from './locales/pt-BR';

export type Lang = 'en' | 'pt-BR';
export const LANGS: { id: Lang; label: string; short: string }[] = [
  { id: 'en', label: 'English', short: 'EN' },
  { id: 'pt-BR', label: 'Português (Brasil)', short: 'PT' },
];
export const DEFAULT_LANG: Lang = 'en';
export const LANG_KEY = 'flauta.lang';

export type MessageKey = keyof typeof en;
const MESSAGES: Record<Lang, Record<MessageKey, string>> = { en, 'pt-BR': ptBR };

export const isLang = (value: unknown): value is Lang => value === 'en' || value === 'pt-BR';

function readStored(): Lang {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (isLang(v)) return v;
  } catch { /* sem armazenamento: usa o padrão */ }
  return DEFAULT_LANG;
}

let current: Lang = readStored();

export const getLang = (): Lang => current;

/** Troca o idioma em uso. Com `persist`, também grava a escolha. */
export function setLang(lang: Lang, persist = true): void {
  current = lang;
  if (!persist) return;
  try { localStorage.setItem(LANG_KEY, lang); } catch { /* segue sem salvar */ }
}

/** Escolhe um valor pelo idioma atual (usado para os arquivos JSON de conteúdo). */
export const pick = <T>(byLang: Record<Lang, T>): T => byLang[current];

/** Texto da interface. `{nome}` é trocado pelo valor de `vars.nome`. */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const text = MESSAGES[current][key] ?? MESSAGES.en[key] ?? key;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}

/** Locale para datas e números. */
export const locale = (): string => current;

/** Aplica o idioma atual ao HTML estático (atributos data-i18n*). */
export function translateDocument(root: ParentNode = document): void {
  document.documentElement.lang = current;
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n as MessageKey);
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-html]').forEach((el) => {
    el.innerHTML = t(el.dataset.i18nHtml as MessageKey);
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-aria-label]').forEach((el) => {
    el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel as MessageKey));
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((el) => {
    el.setAttribute('title', t(el.dataset.i18nTitle as MessageKey));
  });
}
