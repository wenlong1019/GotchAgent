import { useEffect, useMemo, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { Button } from '@/components/ui/button'
import { safeCopyToClipboard } from '@/lib/clipboard'
import { useTranslation } from '@/lib/use-translation'

type CompanionPairingProps = {
    baseUrl: string
}

const COMPANION_DEEPLINK_SCHEME = 'gotchagent://bind'
const ACCESS_TOKEN_PREFIX = 'gotchagent_access_token::'

function readAccessToken(baseUrl: string): string {
    if (typeof window === 'undefined') return ''
    try {
        return window.localStorage.getItem(`${ACCESS_TOKEN_PREFIX}${baseUrl}`) ?? ''
    } catch {
        return ''
    }
}

function buildDeeplink(hub: string, code: string): string {
    const params = new URLSearchParams({ hub, code })
    return `${COMPANION_DEEPLINK_SCHEME}?${params.toString()}`
}

export function CompanionPairing({ baseUrl }: CompanionPairingProps) {
    const { t } = useTranslation()
    const [revealed, setRevealed] = useState(false)
    const [copied, setCopied] = useState(false)
    const canvasRef = useRef<HTMLCanvasElement | null>(null)

    const supported = /^https:\/\//i.test(baseUrl)
    const accessToken = useMemo(() => readAccessToken(baseUrl), [baseUrl])

    const deeplink = useMemo(() => {
        const hub = (baseUrl || '').trim()
        const code = (accessToken || '').trim()
        if (!supported || !hub || !code) return ''
        return buildDeeplink(hub, code)
    }, [supported, baseUrl, accessToken])

    useEffect(() => {
        if (!revealed || !deeplink || !canvasRef.current) return
        let cancelled = false
        QRCode.toCanvas(canvasRef.current, deeplink, {
            errorCorrectionLevel: 'M',
            margin: 2,
            scale: 6,
            color: {
                dark: '#000000',
                light: '#ffffff'
            }
        }).catch(() => {
            // QR rendering failures are non-fatal; the textual link below still works.
        })
        return () => {
            cancelled = true
            void cancelled
        }
    }, [deeplink, revealed])

    const handleCopy = async () => {
        if (!deeplink) return
        try {
            await safeCopyToClipboard(deeplink)
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
        } catch {
            // Clipboard may be unavailable (e.g. insecure context); user can long-press the link instead.
        }
    }

    if (!supported) {
        return <p className="text-sm text-[var(--app-hint)]">{t('settings.companion.https')}</p>
    }

    if (!deeplink) {
        return (
            <p className="text-sm text-[var(--app-hint)]">
                {t('settings.companion.noToken')}
            </p>
        )
    }

    return (
        <div className="flex flex-col gap-3">
            <p className="text-sm text-[var(--app-hint)]">
                {t('settings.companion.description')}
            </p>

            {!revealed ? (
                <Button
                    type="button"
                    variant="outline"
                    onClick={() => setRevealed(true)}
                    className="self-center"
                >
                    {t('settings.companion.showQr')}
                </Button>
            ) : (
                <div className="flex flex-col items-center gap-3">
                    <canvas
                        ref={canvasRef}
                        className="h-auto max-w-full rounded-xl bg-white p-2"
                        aria-label={t('settings.companion.qrAriaLabel')}
                    />
                    <div className="flex flex-wrap gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={handleCopy}
                        >
                            {copied ? t('settings.companion.copied') : t('settings.companion.copyLink')}
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setRevealed(false)}
                        >
                            {t('settings.companion.hide')}
                        </Button>
                    </div>
                    <p className="text-xs text-[var(--app-hint)] break-all text-center">
                        {deeplink}
                    </p>
                </div>
            )}
        </div>
    )
}
