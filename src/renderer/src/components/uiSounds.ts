const soundPaths = {
  genericButton: 'sounds/ui/GENERIC-BUTTON-CLICK.wav',
  hover: 'sounds/ui/HOVER-SOUND.wav',
  confirmButton: 'sounds/ui/CONFIRM-BUTTON-CLICK.wav',
  backOrCancelButton: 'sounds/ui/BACK-OR-CANCEL-BUTTON-CLICK.wav',
  deleteButton: 'sounds/ui/DELETE-BUTTON-CLICK.wav',
  attention: 'sounds/ui/ATENTION-SOUND.wav',
  checkboxOn: 'sounds/ui/CHECK_BTN.wav',
  checkboxOff: 'sounds/ui/CHECK_BTN_OFF.wav',
  scroll: 'sounds/ui/SCROLL.wav',
  kanbanGrab: 'sounds/ui/KANBAN-GRAB.wav',
  kanbanLeave: 'sounds/ui/KANBAN-LEAVE.wav',
  welcome: 'sounds/ui/WELCOME-SOUND.mp3',
  profileEnter: 'sounds/ui/PROFILE-ENTER-SOUND.wav',
  newTask: 'sounds/ui/NEW-TASK.wav'
} as const

export type UiSound = keyof typeof soundPaths

let uiSoundsEnabled = true
let uiSoundsVolume = 1

export function setUiSoundsEnabled(enabled: boolean): void {
  uiSoundsEnabled = enabled
}

export function setUiSoundsEnabledAndVolume(enabled: boolean, volumePercent: number): void {
  uiSoundsEnabled = enabled
  setUiSoundsVolume(volumePercent)
}

export function setUiSoundsVolume(volumePercent: number): void {
  uiSoundsVolume = Math.min(1, Math.max(0, volumePercent / 100))
}

export function getUiSoundsVolume(): number {
  return uiSoundsVolume
}

export function playUiSound(sound: UiSound): void {
  if (!uiSoundsEnabled) return

  const soundPath = soundPaths[sound]
  const audio = new Audio(new URL(soundPath, document.baseURI).toString())
  audio.volume = uiSoundsVolume
  void audio.play().catch((cause: unknown) => {
    console.error(`Não foi possível reproduzir o som da interface (${soundPath}).`, cause)
  })
}
