import { useEffect, useState } from 'react'
import { data } from '../api/data'
import { usePreferences } from '../features/settings/preferencesContext'
import {
  isSyncOutOfDate,
  SYNC_DEFAULT_REFRESH_SECONDS,
  type SyncStatus
} from '../../../shared/sync'
import { tr } from '../../../shared/i18n'

const timers = new Map<string, { id: number; users: number }>()

// Os indicadores da barra lateral e do topo dividem o mesmo relógio, para não consultar em dobro.
function pollSyncStatus(key: string, seconds: number): () => void {
  const timer = timers.get(key) ?? {
    id: window.setInterval(() => void data.sync.status().catch(() => undefined), seconds * 1000),
    users: 0
  }
  timer.users += 1
  timers.set(key, timer)
  return () => {
    timer.users -= 1
    if (timer.users > 0) return
    window.clearInterval(timer.id)
    timers.delete(key)
  }
}

export function SyncConnectionIndicator({
  profileId,
  dotOnly = false
}: {
  profileId: string
  dotOnly?: boolean
}): React.JSX.Element {
  const { preferences } = usePreferences()
  const { syncEnabled, syncApiUrl, syncAutoCommit } = preferences
  const [snapshot, setSnapshot] = useState<{
    profileId: string
    apiUrl: string
    status: SyncStatus | null
  } | null>(null)

  useEffect(() => {
    if (!syncEnabled) return
    let cancelled = false
    const unsubscribe = data.sync.onStatusChange((updatedProfileId, status) => {
      if (!cancelled && updatedProfileId === profileId && status.apiUrl === syncApiUrl)
        setSnapshot({ profileId, apiUrl: syncApiUrl, status })
    })
    const refresh = (): void => {
      void data.sync.status().catch(() => {
        if (!cancelled) setSnapshot({ profileId, apiUrl: syncApiUrl, status: null })
      })
    }
    refresh()
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [profileId, syncApiUrl, syncEnabled])

  const status =
    snapshot?.profileId === profileId && snapshot.apiUrl === syncApiUrl ? snapshot.status : null
  const refreshSeconds = status?.refreshSeconds ?? SYNC_DEFAULT_REFRESH_SECONDS

  useEffect(() => {
    if (!syncEnabled) return
    return pollSyncStatus(`${profileId} ${syncApiUrl} ${refreshSeconds}`, refreshSeconds)
  }, [profileId, syncApiUrl, syncEnabled, refreshSeconds])
  const state =
    !syncEnabled || (status !== null && !status.hasToken)
      ? 'local'
      : !status?.online || Boolean(status.tokenStorageError)
        ? 'disconnected'
        : isSyncOutOfDate(status)
          ? 'unsynced'
          : 'synced'
  const labels = {
    local: 'Local (Isolado)',
    disconnected: tr('syncConnectionIndicator.desconectado'),
    synced: tr('syncConnectionIndicator.sincronizado'),
    unsynced: tr('syncConnectionIndicator.desincronizado')
  }

  const hint =
    state === 'unsynced' && syncAutoCommit
      ? tr('syncConnectionIndicator.sincronizacaoPausadaHaNovidadesPara')
      : labels[state]

  return (
    <span
      className={`sync-connection-indicator is-${state}${dotOnly ? ' online-indicator' : ''}`}
      role="status"
      aria-label={hint}
      title={hint}
    >
      {!dotOnly && (
        <>
          <span aria-hidden="true" />
          {labels[state]}
        </>
      )}
    </span>
  )
}
