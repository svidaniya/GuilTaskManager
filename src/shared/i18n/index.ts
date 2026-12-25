import i18n from 'i18next'
import { en } from './locales/en'
import { ptBR } from './locales/pt-BR'

/** Cada idioma aparece no seletor com o próprio nome. */
export const LANGUAGES = [
  { value: 'pt-BR', label: 'Português (Brasil)' },
  { value: 'en', label: 'English' }
] as const

export type Language = (typeof LANGUAGES)[number]['value']

type Translations = typeof ptBR
type KeyOf<T> = {
  [K in Extract<keyof T, string>]: T[K] extends string ? K : `${K}.${KeyOf<T[K]>}`
}[Extract<keyof T, string>]
// Plurais são pedidos sem o sufixo.
type WithoutPlural<K> = K extends `${infer Base}_${'one' | 'other'}` ? Base : K
export type TranslationKey = WithoutPlural<KeyOf<Translations>>

// Fica no aparelho: fora das preferências, para não entrar no pacote sincronizado.
const STORAGE_KEY = 'guil.language'

export const isLanguage = (value: unknown): value is Language =>
  LANGUAGES.some((language) => language.value === value)

// Na interface o idioma vem do aparelho; o processo principal não tem localStorage
// e recebe o idioma da janela.
const stored = (
  globalThis as { localStorage?: { getItem(key: string): string | null } }
).localStorage?.getItem(STORAGE_KEY)

// Síncrono: há textos definidos no carregamento dos módulos.
void i18n.init({
  resources: { 'pt-BR': { translation: ptBR }, en: { translation: en } },
  lng: isLanguage(stored) ? stored : 'pt-BR',
  fallbackLng: 'pt-BR',
  initAsync: false,
  // O React já escapa o que é exibido.
  interpolation: { escapeValue: false }
})

export function tr(key: TranslationKey, values?: Record<string, unknown>): string {
  return i18n.t(key as string, values ?? {}) as string
}

/** Idioma em uso, também para formatar datas e números. */
export const language = (): Language => i18n.language as Language

export function setLanguage(next: Language): void {
  void i18n.changeLanguage(next)
}

// Nomes criados pelo app e gravados no banco: traduzidos só na tela, e só enquanto
// ninguém os renomear.
const DEFAULT_NAMES: Record<string, TranslationKey> = {
  Pendente: 'defaults.pending',
  Concluída: 'defaults.completed',
  Cancelada: 'defaults.cancelled',
  Geral: 'defaults.general',
  Urgente: 'defaults.urgent',
  Alta: 'defaults.high',
  Baixa: 'defaults.low',
  'Tarefas sem um contexto específico.': 'defaults.generalDescription'
}

export const displayName = (name: string): string =>
  Object.hasOwn(DEFAULT_NAMES, name) ? tr(DEFAULT_NAMES[name]) : name
