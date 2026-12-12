package app.gotchagent.protocol.pairing

import java.net.URI
import java.net.URISyntaxException

/**
 * The in-app scanner accepts both pairing codes from the Hub.
 *
 * 1. The companion deep link `gotchagent://bind?hub=<url>&code=<accessToken>`
 *    is also available from the Web settings screen.
 * 2. The Web link `https://ui.example.com/#hub=<url>&token=<accessToken>`
 *    keeps the credentials in a fragment.
 *
 * The intent-filter deep-link path stays [BindLink.parse]-only: the OS never
 * routes web URLs to the app.
 */
object PairingLinks {

    /** Parses [raw] as a companion deeplink, falling back to the web QR form. */
    fun parse(raw: String): BindLink? = BindLink.parse(raw) ?: parseWebUrl(raw)

    /**
     * Parses the web direct-access QR: any absolute HTTPS URL whose fragment
     * (preferred) or query carries non-blank `hub` (itself an HTTPS URL) and
     * `token` params. Self-hosted clients can serve the web app from their
     * own origin. Returns null otherwise.
     */
    fun parseWebUrl(raw: String): BindLink? {
        val uri = try {
            URI(raw.trim())
        } catch (_: URISyntaxException) {
            return null
        }
        val scheme = uri.scheme?.lowercase() ?: return null
        if (scheme != "https") return null
        if ((uri.host ?: uri.authority).isNullOrBlank()) return null

        val fragmentParams = uri.rawFragment?.takeIf { it.isNotEmpty() }?.let {
            BindLink.parseFormQuery(it) ?: return null
        }
        val queryParams = uri.rawQuery?.takeIf { it.isNotEmpty() }?.let {
            BindLink.parseFormQuery(it) ?: return null
        }
        if (fragmentParams == null && queryParams == null) return null

        val hub = (if (fragmentParams != null && "hub" in fragmentParams) fragmentParams["hub"] else queryParams?.get("hub"))
            ?.takeIf { it.isNotBlank() } ?: return null
        val token = (if (fragmentParams != null && "token" in fragmentParams) fragmentParams["token"] else queryParams?.get("token"))
            ?.takeIf { it.isNotBlank() } ?: return null
        if (!BindLink.isHttpsUrl(hub)) return null
        return BindLink(hubUrl = hub, accessToken = token)
    }
}
