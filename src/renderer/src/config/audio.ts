const attention = 'sounds/ui/ATENTION-SOUND.mp3'
const ui = {
  genericButton: 'sounds/ui/GENERIC-BUTTON-CLICK.wav',
  hover: 'sounds/ui/HOVER-SOUND.wav',
  confirmButton: 'sounds/ui/CONFIRM-BUTTON-CLICK.wav',
  backOrCancelButton: 'sounds/ui/BACK-OR-CANCEL-BUTTON-CLICK.wav',
  deleteButton: 'sounds/ui/DELETE-BUTTON-CLICK.wav',
  attention,
  checkboxOn: 'sounds/ui/CHECK_BTN.wav',
  checkboxOff: 'sounds/ui/CHECK_BTN_OFF.wav',
  scroll: 'sounds/ui/SCROLL.wav',
  kanbanGrab: 'sounds/ui/KANBAN-GRAB.wav',
  kanbanLeave: 'sounds/ui/KANBAN-LEAVE.wav',
  welcome: 'sounds/ui/WELCOME-SOUND.mp3',
  profileEnter: 'sounds/ui/PROFILE-ENTER-SOUND.wav',
  newTask: 'sounds/ui/NEW-TASK.wav'
} as const

export const AUDIO_PATHS = {
  ui,
  notifications: {
    generic: 'sounds/notifications/GENERIC-NOTIFICATION.wav',
    pomodoro: 'sounds/notifications/POMODORO-COMPLETE.wav',
    attention
  },
  workspace: 'sounds/ui/WORKSPACE-BG.mp3'
} as const
