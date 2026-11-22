const soundPaths = {
  genericButton: 'sounds/ui/GENERIC-BUTTON-CLICK.wav',
  confirmButton: 'sounds/ui/CONFIRM-BUTTON-CLICK.wav',
  scroll: 'sounds/ui/SCROLL.wav',
  welcome: 'sounds/ui/WELCOME-SOUND.wav',
  newTask: 'sounds/ui/NEW-TASK.wav'
} as const

export type UiSound = keyof typeof soundPaths

let uiSoundsEnabled = true

export function setUiSoundsEnabled(enabled: boolean): void {
  uiSoundsEnabled = enabled
}

export function playUiSound(sound: UiSound): void {
  if (!uiSoundsEnabled) return

  const soundPath = soundPaths[sound]
  const audio = new Audio(new URL(soundPath, document.baseURI).toString())
  void audio.play().catch((cause: unknown) => {
    console.error(`Não foi possível reproduzir o som da interface (${soundPath}).`, cause)
  })
}
