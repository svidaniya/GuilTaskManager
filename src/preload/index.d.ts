import type { WorkspaceBackgroundImage } from '../shared/preferences'
import type { NotificationOptions, NotificationTarget } from '../shared/notifications'
export {}

declare global {
  interface Window {
    api: {
      getApiBaseUrl: () => Promise<string>
      getAppVersion: () => Promise<string>
      app: {
        copyText: (text: string) => Promise<void>
        pasteText: () => Promise<string>
        onRoutineTasksCreated: (callback: () => void) => () => void
        importWorkspaceBackgroundImage: (
          dataUrl: string,
          name: string
        ) => Promise<WorkspaceBackgroundImage>
        deleteWorkspaceBackgroundImage: (url: string) => Promise<boolean>
        importWorkspaceMusic: () => Promise<{ url: string; name: string } | null>

        onBackupActivity: (callback: (active: boolean) => void) => () => void
        onSyncActivity: (callback: (active: boolean) => void) => () => void
        pickBackupDirectory: () => Promise<string | null>
        setLanguage: (language: string) => Promise<void>
        getStartOnLogin: () => Promise<{ enabled: boolean; canChange: boolean }>
        setStartOnLogin: (enabled: boolean) => Promise<boolean>
        isWindowVisible: () => Promise<boolean>
        onWindowVisibilityChange: (callback: (visible: boolean) => void) => () => void
      }
      window: {
        hasCustomTitleBar: boolean
        minimize: () => void
        toggleMaximize: () => void
        close: () => void
        isMaximized: () => Promise<boolean>
        onMaximizedChange: (callback: (maximized: boolean) => void) => () => void
      }
      notifications: {
        isMinimized: () => Promise<boolean>
        onNavigate: (callback: (target: NotificationTarget) => void) => () => void
        onRequested: (callback: (options: NotificationOptions) => void) => () => void
        show: (options: NotificationOptions) => Promise<void>
      }
    }
  }
}
