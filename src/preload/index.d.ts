import type { WorkspaceBackgroundImage } from '../shared/preferences'
import type { NotificationOptions, NotificationTarget } from '../shared/notifications'
export {}

declare global {
  interface Window {
    api: {
      getApiBaseUrl: () => Promise<string>
      getAppVersion: () => Promise<string>
      app: {
        onRoutineTasksCreated: (callback: () => void) => () => void
        importWorkspaceBackgroundImage: (
          dataUrl: string,
          name: string
        ) => Promise<WorkspaceBackgroundImage>
        deleteWorkspaceBackgroundImage: (url: string) => Promise<boolean>
        importWorkspaceMusic: () => Promise<{ url: string; name: string } | null>

        getStartOnLogin: () => Promise<{ enabled: boolean; canChange: boolean }>
        setStartOnLogin: (enabled: boolean) => Promise<boolean>
        isWindowVisible: () => Promise<boolean>
        onWindowVisibilityChange: (callback: (visible: boolean) => void) => () => void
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
