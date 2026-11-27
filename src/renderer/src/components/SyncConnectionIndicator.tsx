import { useEffect, useState } from 'react'
import { data } from '../api/data'
import { usePreferences } from '../features/settings/preferencesContext'
import { isSyncOutOfDate, type SyncStatus } from '../../../shared/sync'

export function SyncConnectionIndicator({
  profileId,
  dotOnly = false
}: {
  profileId: string
  dotOnly?: boolean
}): React.JSX.Element {
  const { preferences } = usePreferences()
  const { syncEnabled, syncApiUrl } = preferences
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
    const interval = window.setInterval(refresh, 60_000)
    return () => {
      cancelled = true
      unsubscribe()
      window.clearInterval(interval)
    }
  }, [profileId, syncApiUrl, syncEnabled])

  const status =
    snapshot?.profileId === profileId && snapshot.apiUrl === syncApiUrl ? snapshot.status : null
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
    disconnected: 'Desconectado',
    synced: 'Sincronizado',
    unsynced: 'Desincronizado'
  }

  return (
    <span
      className={`sync-connection-indicator is-${state}${dotOnly ? ' online-indicator' : ''}`}
      role="status"
      aria-label={labels[state]}
      title={labels[state]}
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
