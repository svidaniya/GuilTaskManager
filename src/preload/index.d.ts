import type { WorkspaceBackgroundImage } from '../shared/preferences'
export {}

declare global {
  interface Window {
    api: {
      getApiBaseUrl: () => Promise<string>
      getAppVersion: () => Promise<string>
      app: {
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
        show: (title: string, description: string) => Promise<void>
      }
    }
  }
}
