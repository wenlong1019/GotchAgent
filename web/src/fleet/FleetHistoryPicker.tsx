import { useState } from 'react'
import { useTranslation } from '@/lib/use-translation'

type Props = {
    history: { id: string; label: string }[]
    onSelect: (target: string) => Promise<void>
    onClose: () => void
}

export function FleetHistoryPicker({ history, onSelect, onClose }: Props) {
    const { t } = useTranslation()
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)
    async function select(target: string) {
        if (!target || busy) return
        setBusy(true)
        setError('')
        try {
            await onSelect(target)
            onClose()
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err))
        } finally {
            setBusy(false)
        }
    }

    return <section className="mx-auto max-w-content px-4 py-2 text-sm">
        <div className="flex items-center gap-3 rounded-xl bg-[var(--app-secondary-bg)] px-3 py-2">
            {history.length ? <select
                aria-label={t('fleet.switch')}
                value=""
                disabled={busy}
                onChange={event => void select(event.target.value)}
                className="h-10 min-w-0 flex-1 rounded-lg bg-[var(--app-bg)] px-2 focus-visible:outline-[var(--app-link)]"
            >
                <option value="" disabled>{t(busy ? 'fleet.connecting' : 'fleet.chooseHistory')}</option>
                {history.map(row => <option key={row.id} value={row.id}>{row.label}</option>)}
            </select> : <p className="flex-1 text-[var(--app-hint)]">{t('fleet.noHistory')}</p>}
            <button type="button" disabled={busy} className="min-h-10 px-2 text-[var(--app-link)]" onClick={onClose}>
                {t('button.close')}
            </button>
        </div>
        {error && <p className="mt-2 text-red-600 dark:text-red-300" role="alert">{error}</p>}
    </section>
}
