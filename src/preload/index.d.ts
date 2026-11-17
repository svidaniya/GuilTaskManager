export {}

declare global {
  interface Window {
    api: {
      getAppVersion: () => Promise<string>
      storage: {
        get: (key: string) => Promise<unknown | null>
        set: (key: string, value: unknown) => Promise<void>
        remove: (key: string) => Promise<boolean>
      }
    }
  }
}
