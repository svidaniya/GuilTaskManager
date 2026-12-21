export const PROFILE_DATA_CHANGED_EVENT = 'guil:profile-data-changed'

export function notifyProfileDataChanged(): void {
  window.dispatchEvent(new Event(PROFILE_DATA_CHANGED_EVENT))
}
