import { useEffect, useRef } from 'react'
import { useWorkspaces } from './workspaceContext'
import { WorkspaceIconGlyph } from './workspaceIcons'

export function WorkspaceTabs(): React.JSX.Element {
  const { workspaces, activeWorkspaceId, selectWorkspace } = useWorkspaces()
  const scrollerRef = useRef<HTMLDivElement>(null)
  const tabRefs = useRef(new Map<string, HTMLButtonElement>())

  useEffect(() => {
    const tab = tabRefs.current.get(activeWorkspaceId)
    const scroller = scrollerRef.current
    if (!tab || !scroller) return
    const tabBounds = tab.getBoundingClientRect()
    const scrollerBounds = scroller.getBoundingClientRect()
    let delta = 0
    if (tabBounds.left < scrollerBounds.left) delta = tabBounds.left - scrollerBounds.left - 12
    else if (tabBounds.right > scrollerBounds.right)
      delta = tabBounds.right - scrollerBounds.right + 12
    if (!delta) return
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    scroller.scrollBy({ left: delta, behavior: reducedMotion ? 'auto' : 'smooth' })
  }, [activeWorkspaceId, workspaces])

  function focusTab(index: number): void {
    const workspace = workspaces[index]
    if (!workspace) return
    tabRefs.current.get(workspace.id)?.focus()
  }

  return (
    <div className="workspace-tabs-bar">
      <div
        className="workspace-tabs-scroll"
        ref={scrollerRef}
        role="tablist"
        aria-label="Workspaces"
      >
        {workspaces.map((workspace, index) => {
          const selected = workspace.id === activeWorkspaceId
          const tooltip = workspace.description
            ? `${workspace.name} — ${workspace.description}`
            : workspace.name
          return (
            <button
              key={workspace.id}
              ref={(element) => {
                if (element) tabRefs.current.set(workspace.id, element)
                else tabRefs.current.delete(workspace.id)
              }}
              id={`workspace-tab-${workspace.id}`}
              type="button"
              role="tab"
              className="workspace-tab"
              aria-selected={selected}
              aria-controls="workspace-tabpanel"
              tabIndex={selected ? 0 : -1}
              title={tooltip}
              onClick={() => selectWorkspace(workspace.id)}
              onKeyDown={(event) => {
                let nextIndex: number | null = null
                if (event.key === 'ArrowRight') nextIndex = (index + 1) % workspaces.length
                else if (event.key === 'ArrowLeft')
                  nextIndex = (index - 1 + workspaces.length) % workspaces.length
                else if (event.key === 'Home') nextIndex = 0
                else if (event.key === 'End') nextIndex = workspaces.length - 1
                if (nextIndex === null) return
                event.preventDefault()
                focusTab(nextIndex)
              }}
            >
              <WorkspaceIconGlyph icon={workspace.icon} />
              <span className="workspace-tab-label">{workspace.name}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
