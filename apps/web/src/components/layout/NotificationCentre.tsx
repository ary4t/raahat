import { useEffect, useRef, useState } from 'react'
import { Bell, CheckCheck } from 'lucide-react'
import { usePlatform } from '../../lib/platform-store.tsx'
import { useRouter } from '../../lib/router.tsx'

export function NotificationCentre() {
  const { state, unreadNotificationCount, markNotificationRead, markAllNotificationsRead } = usePlatform()
  const { navigate } = useRouter()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-label={`Notifications (${unreadNotificationCount} unread)`}
        aria-expanded={open}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-sm)] text-[var(--ink-secondary)] transition-colors duration-150 hover:bg-[var(--surface-container-low)] hover:text-[var(--ink-primary)] cursor-pointer"
      >
        <Bell className="h-4.5 w-4.5" strokeWidth={1.75} />
        {unreadNotificationCount > 0 && (
          <span className="absolute top-1.5 right-1.5 inline-flex min-w-[16px] h-4 items-center justify-center rounded-full bg-[var(--accent-coral)] px-1 font-mono text-[10px] font-bold text-white">
            {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notification centre"
          className="absolute right-0 mt-2 w-[310px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] shadow-[var(--shadow-overlay)] sm:w-[360px]"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
            <p className="text-[14px] font-semibold text-[var(--ink-primary)]">
              Notifications ({unreadNotificationCount} unread)
            </p>
            {unreadNotificationCount > 0 && (
              <button
                type="button"
                onClick={markAllNotificationsRead}
                className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--primary)] hover:underline cursor-pointer"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-[340px] divide-y divide-[var(--border-subtle)] overflow-y-auto">
            {state.notifications.length === 0 ? (
              <p className="p-4 text-[13.5px] text-[var(--ink-secondary)]">No notifications yet.</p>
            ) : (
              state.notifications.map(n => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    markNotificationRead(n.id)
                    setOpen(false)
                    if (n.linkTo) navigate(n.linkTo)
                  }}
                  className={`block w-full px-4 py-3 text-left transition-colors hover:bg-[var(--surface-container-low)] cursor-pointer ${
                    n.read ? 'opacity-75' : 'bg-[var(--tint-sky)]/45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[13.5px] font-semibold text-[var(--ink-primary)]">{n.title}</p>
                    {!n.read && <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-[var(--primary)]" />}
                  </div>
                  <p className="mt-0.5 text-[12.5px] leading-snug text-[var(--ink-secondary)]">{n.body}</p>
                  <p className="mt-1 font-mono text-[11px] text-[var(--ink-tertiary)]">{n.createdAt}</p>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
