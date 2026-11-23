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
let sequentialUiSounds: UiSound[] = []
let sequentialAudio: HTMLAudioElement | null = null
let sequentialPlaybackActive = false

export function setUiSoundsEnabled(enabled: boolean): void {
  uiSoundsEnabled = enabled
  if (!enabled) stopSequentialUiSounds()
}

export function setUiSoundsEnabledAndVolume(enabled: boolean, volumePercent: number): void {
  setUiSoundsEnabled(enabled)
  setUiSoundsVolume(volumePercent)
}

export function setUiSoundsVolume(volumePercent: number): void {
  uiSoundsVolume = Math.min(1, Math.max(0, volumePercent / 100))
  if (uiSoundsVolume === 0) stopSequentialUiSounds()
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

export function playUiSoundSequentially(sound: UiSound): void {
  if (!uiSoundsEnabled || uiSoundsVolume === 0) return
  sequentialUiSounds = [sound]
  playNextSequentialUiSound()
}

export function clearQueuedUiSounds(): void {
  sequentialUiSounds = []
}

function playNextSequentialUiSound(): void {
  if (sequentialPlaybackActive || !uiSoundsEnabled || uiSoundsVolume === 0) return
  const sound = sequentialUiSounds.shift()
  if (!sound) return

  sequentialAudio ??= new Audio()
  sequentialAudio.src = new URL(soundPaths[sound], document.baseURI).toString()
  sequentialAudio.volume = uiSoundsVolume
  sequentialAudio.currentTime = 0
  sequentialPlaybackActive = true

  let completed = false
  const finish = (): void => {
    if (completed) return
    completed = true
    sequentialPlaybackActive = false
    if (sequentialAudio) {
      sequentialAudio.onended = null
      sequentialAudio.onerror = null
    }
    playNextSequentialUiSound()
  }

  sequentialAudio.onended = finish
  sequentialAudio.onerror = finish
  void sequentialAudio.play().catch(finish)
}

function stopSequentialUiSounds(): void {
  sequentialUiSounds = []
  sequentialPlaybackActive = false
  if (!sequentialAudio) return
  sequentialAudio.pause()
  sequentialAudio.currentTime = 0
  sequentialAudio.onended = null
  sequentialAudio.onerror = null
}
