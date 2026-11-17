import type { CreateTaskInput, Task, TaskStatus, UpdateTaskInput } from '../shared/task'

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
      tasks: {
        list: () => Promise<Task[]>
        create: (input: CreateTaskInput) => Promise<Task>
        update: (id: string, input: UpdateTaskInput) => Promise<Task>
        setStatus: (id: string, status: TaskStatus) => Promise<Task>
        complete: (id: string) => Promise<Task>
        reopen: (id: string) => Promise<Task>
        cancel: (id: string) => Promise<Task>
        delete: (id: string) => Promise<boolean>
      }
    }
  }
}
