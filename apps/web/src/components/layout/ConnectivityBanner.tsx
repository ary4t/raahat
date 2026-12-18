import { useEffect, useState } from 'react'
import { WifiOff } from 'lucide-react'
import { useI18n } from '../../lib/i18n.tsx'

export function ConnectivityBanner() {
  const { t } = useI18n()
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true))

  useEffect(() => {
    const onOnline = () => setOnline(true)
    const onOffline = () => setOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  if (online) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-[var(--error-ink)]/20 bg-[var(--error-bg)] px-4 py-2.5 text-[13px] font-medium text-[var(--error-ink)]"
    >
      <div className="container-stage flex items-center gap-2">
        <WifiOff className="h-4 w-4 shrink-0" />
        <span>{t('offline.banner')}</span>
      </div>
    </div>
  )
}
