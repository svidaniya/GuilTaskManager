import { language, type Language } from '../../../shared/i18n'

document.documentElement.lang = language()
// O processo principal (bandeja, notificações e API) segue o idioma da janela.
void window.api.app.setLanguage(language())

/** Recarrega a janela para que todos os textos, inclusive os fixos, sejam refeitos. */
export function changeLanguage(next: Language): void {
  localStorage.setItem('guil.language', next)
  window.location.reload()
}
