import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, Bell, Check, CheckCheck, RefreshCw } from 'lucide-react'
import { useAuth } from '../../lib/auth.tsx'
import { formatLocalDateTimeIST, useI18nOptional } from '../../lib/i18n.tsx'
import { usePlatform, type PlatformNotification } from '../../lib/platform-store.tsx'
import { useRouter } from '../../lib/router.tsx'

function categoryLabel(category: PlatformNotification['category'], t: ReturnType<typeof useI18nOptional>['t']): string {
  if (category === 'action_required') return t('notifications.catActionRequired')
  if (category === 'deliveries') return t('notifications.catDeliveries')
  return t('notifications.catDonations')
}

export function NotificationCentre() {
  const { status } = useAuth()
  const { lang, t } = useI18nOptional()
  const {
    notifications,
    unreadNotificationCount,
    notificationsSyncStatus,
    refreshLiveNotifications,
    markNotificationRead,
    markAllNotificationsRead,
  } = usePlatform()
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

  const { unreadItems, readItems } = useMemo(() => {
    const unread: PlatformNotification[] = []
    const read: PlatformNotification[] = []
    for (const item of notifications) {
      if (item.read) read.push(item)
      else unread.push(item)
    }
    return { unreadItems: unread, readItems: read }
  }, [notifications])

  if (status !== 'authenticated') {
    return null
  }

  const renderItem = (n: PlatformNotification) => (
    <div
      key={n.id}
      className={`px-4 py-3 transition-colors ${
        n.read ? 'bg-[var(--surface-container-lowest)] opacity-80' : 'bg-[var(--tint-sky)]/45'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex rounded-full border border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--ink-secondary)]">
              {categoryLabel(n.category, t)}
            </span>
            {n.referenceNumber && (
              <span className="font-mono text-[10.5px] text-[var(--ink-tertiary)]">{n.referenceNumber}</span>
            )}
          </div>
          <p className="mt-1 text-[13.5px] font-semibold text-[var(--ink-primary)]">{n.title}</p>
        </div>
        {!n.read && (
          <span
            aria-label="Unread notification"
            className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[var(--primary)]"
          />
        )}
      </div>

      <p className="mt-0.5 text-[12.5px] leading-snug text-[var(--ink-secondary)]">{n.body}</p>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[11px] text-[var(--ink-tertiary)]">
          {n.createdAtIso ? formatLocalDateTimeIST(n.createdAtIso, lang) : n.createdAt}
        </span>
        <div className="flex items-center gap-2">
          {!n.read && (
            <button
              type="button"
              onClick={() => markNotificationRead(n.id)}
              className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-container-lowest)] px-2 py-1 text-[11.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <Check className="h-3 w-3" />
              {t('notifications.markRead')}
            </button>
          )}
          {n.linkTo && (
            <button
              type="button"
              onClick={() => {
                if (!n.read) markNotificationRead(n.id)
                setOpen(false)
                navigate(n.linkTo!)
              }}
              className="inline-flex items-center gap-0.5 text-[12px] font-medium text-[var(--primary)] hover:underline cursor-pointer"
            >
              {t('notifications.open')}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  )

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open
          setOpen(next)
          if (next) void refreshLiveNotifications()
        }}
        aria-label={`Notifications (${unreadNotificationCount} unread)`}
        aria-expanded={open}
        aria-controls="raahat-notification-panel"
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
          id="raahat-notification-panel"
          role="dialog"
          aria-label="Private notification centre"
          className="absolute right-0 mt-2 w-[320px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--surface-container-lowest)] shadow-[var(--shadow-overlay)] sm:w-[390px]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
            <div>
              <p className="text-[14px] font-semibold text-[var(--ink-primary)]">
                {t('notifications.panelHeading')} ({unreadNotificationCount} {t('notifications.unreadUnit')})
              </p>
              {notificationsSyncStatus === 'offline' && (
                <p className="text-[11px] text-[var(--ink-tertiary)]">{t('notifications.offlineNote')}</p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void refreshLiveNotifications()}
                aria-label={t('notifications.refresh')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--ink-secondary)] hover:bg-[var(--surface-container-low)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${notificationsSyncStatus === 'loading' ? 'animate-spin' : ''}`} />
              </button>
              {unreadNotificationCount > 0 && (
                <button
                  type="button"
                  onClick={markAllNotificationsRead}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--primary)] hover:underline cursor-pointer"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  {t('notifications.markAllRead')}
                </button>
              )}
            </div>
          </div>

          <div className="max-h-[380px] overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="p-4">
                <p className="text-[13.5px] font-medium text-[var(--ink-primary)]">{t('notifications.emptyTitle')}</p>
                <p className="mt-1 text-[12.5px] text-[var(--ink-secondary)]">
                  {t('notifications.emptyBody')}
                </p>
              </div>
            ) : (
              <div>
                {unreadItems.length > 0 && (
                  <div>
                    <div className="border-b border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-tertiary)]">
                      {t('notifications.unreadSection')} ({unreadItems.length})
                    </div>
                    <div className="divide-y divide-[var(--border-subtle)]">
                      {unreadItems.map(renderItem)}
                    </div>
                  </div>
                )}

                {readItems.length > 0 && (
                  <div>
                    <div className="border-y border-[var(--border-subtle)] bg-[var(--surface-container-low)] px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-tertiary)]">
                      {t('notifications.earlierSection')} ({readItems.length})
                    </div>
                    <div className="divide-y divide-[var(--border-subtle)]">
                      {readItems.map(renderItem)}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
