package app.gotchagent.companion.di

import android.content.Context
import androidx.datastore.preferences.preferencesDataStore
import app.gotchagent.companion.fcm.RegisterDeviceWorker
import app.gotchagent.companion.feature.chat.composer.DataStoreDictationPrefs
import app.gotchagent.companion.feature.chat.composer.DictationPrefs
import app.gotchagent.companion.feature.files.DirectoryExpandPrefs
import app.gotchagent.companion.feature.files.DirectorySortPrefs
import app.gotchagent.companion.feature.files.MarkdownPreviewPrefs
import app.gotchagent.companion.feature.files.PendingDownloadPrefs
import app.gotchagent.companion.feature.files.filesDirExpandDataStore
import app.gotchagent.companion.feature.newsession.DataStoreNewSessionPrefs
import app.gotchagent.companion.feature.newsession.NewSessionPrefs
import app.gotchagent.companion.feature.pairing.PairingClient
import app.gotchagent.companion.feature.pairing.PairingClientFactory
import app.gotchagent.companion.feature.sessions.DataStoreSessionExportFormatStore
import app.gotchagent.companion.feature.sessions.SessionExportFormatStore
import app.gotchagent.companion.feature.settings.AppLanguage
import app.gotchagent.companion.feature.settings.CodeWrapPrefs
import app.gotchagent.companion.feature.settings.LanguagePrefs
import app.gotchagent.companion.feature.sessions.SessionListOrderPrefs
import app.gotchagent.companion.feature.settings.ThemePrefs
import app.gotchagent.companion.feature.share.ContentResolverShareReader
import app.gotchagent.companion.feature.share.ShareInbox
import app.gotchagent.companion.feature.share.SharedInput
import java.io.File
import app.gotchagent.data.push.EncryptedPrefsPushIdentityStore
import app.gotchagent.data.push.PushIdentityManager
import app.gotchagent.data.push.PushMessageDecoder
import app.gotchagent.companion.push.PushBinding
import app.gotchagent.data.api.GotchAgentApi
import app.gotchagent.data.auth.AuthEvents
import app.gotchagent.data.auth.AuthTerminalReason
import app.gotchagent.data.auth.CredentialStore
import app.gotchagent.data.auth.EncryptedPrefsCredentialStore
import app.gotchagent.data.auth.HubRegistry
import app.gotchagent.data.auth.HubRegistryStorage
import app.gotchagent.data.push.ApiPushDeviceGateway
import app.gotchagent.data.push.DeviceRegistrar
import app.gotchagent.data.push.PushActionRunner
import app.gotchagent.data.push.PushHubAccess
import app.gotchagent.protocol.pairing.BindLink
import app.gotchagent.protocol.wire.AuthResponse
import app.gotchagent.protocol.wire.GotchAgentJson
import app.gotchagent.protocol.wire.HubHealthResponse
import app.gotchagent.protocol.wire.PasskeyLoginResponse
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import okhttp3.OkHttpClient

/** One terminal auth failure, re-emitted off OkHttp threads as a flow. */
data class AuthTerminal(
    val hubUrl: String,
    val reason: AuthTerminalReason,
)

/** Process-wide Preferences DataStore (hub roster + future app settings). */
internal val Context.gotchagentDataStore by preferencesDataStore(name = "gotchagent_prefs")

/**
 * Process-singleton graph, hand-rolled (no Hilt by design — see plan track B).
 * Constructed once in [app.gotchagent.companion.GotchAgentApp]; Compose reads it via
 * [LocalAppGraph]; per-active-hub types live in [HubGraph], swapped by this
 * class whenever `HubRegistry.state`'s active hub changes.
 *
 * Call [start] right after construction: it loads the persisted roster
 * ([ready] flips true) and then keeps [activeHubGraph] in sync with the
 * registry.
 */
class AppGraph(context: Context) {

    private val appContext = context.applicationContext

    /** App-lifetime scope; nothing here is ever torn down before the process. */
    val scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    /** The protocol-configured Json (lenient, ignores unknown keys). */
    val json: Json = GotchAgentJson

    val shareIntakeFailed = MutableStateFlow(false)
    val shareInbox = ShareInbox(File(appContext.noBackupFilesDir, "share-inbox"),
        ContentResolverShareReader(appContext.contentResolver), scope,
        onFailure = { shareIntakeFailed.value = true })

    fun receiveShare(input: SharedInput) {
        if (input.isEmpty) {
            shareIntakeFailed.value = true
            return
        }
        scope.launch {
            try {
                shareInbox.receive(input)
            } catch (cancelled: kotlinx.coroutines.CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                shareIntakeFailed.value = true
            }
        }
    }

    val hubRegistryStorage: HubRegistryStorage =
        DataStoreHubRegistryStorage(appContext.gotchagentDataStore)

    val credentialStore: CredentialStore = EncryptedPrefsCredentialStore(appContext)

    val hubRegistry: HubRegistry = HubRegistry(hubRegistryStorage)

    /**
     * Create-form persistence (last machine / recent paths / draft), app-wide
     * like the web's localStorage twin — machine ids are globally unique, so
     * hub scoping is unnecessary.
     */
    val newSessionPrefs: NewSessionPrefs = DataStoreNewSessionPrefs(appContext.gotchagentDataStore)

    /**
     * Dictation provider + language choices (web `gotchagent-transcription-provider`
     * / `gotchagent-voice-lang` localStorage twins), app-wide: a stale provider id
     * on another hub self-heals through the first-standard fallback.
     */
    val dictationPrefs: DictationPrefs = DataStoreDictationPrefs(appContext.gotchagentDataStore)

    /**
     * Eagerly-cached dictation prefs for non-suspend consumers
     * ([DictationController][app.gotchagent.companion.feature.chat.composer.DictationController]
     * reads them via sync getters per take). May briefly read null on a cold
     * process before the first DataStore emission — the auto-detect/hub-order
     * default, benign for the first take.
     */
    val dictationProviderId: StateFlow<String?> = dictationPrefs.providerId
        .stateIn(scope, SharingStarted.Eagerly, null)

    val dictationLanguage: StateFlow<String?> = dictationPrefs.language
        .stateIn(scope, SharingStarted.Eagerly, null)

    /** Appearance choice (B-M4e); MainActivity reads it at setContent. */
    val themePrefs: ThemePrefs = ThemePrefs(appContext.gotchagentDataStore)

    /** Session-list sort + Active first, app-wide like web's localStorage view keys. */
    val sessionListOrderPrefs: SessionListOrderPrefs = SessionListOrderPrefs(appContext.gotchagentDataStore)

    /** Code-block word-wrap toggle (web useCodeWrap / localStorage 'gotchagent-code-wrap' twin); default off. */
    val codeWrapPrefs: CodeWrapPrefs = CodeWrapPrefs(appContext.gotchagentDataStore)

    /**
     * Files-screen sort choice (web localStorage `gotchagent-directory-sort` twin),
     * app-wide: one sort preference across every session's files screen.
     */
    val directorySortPrefs: DirectorySortPrefs = DirectorySortPrefs(appContext.gotchagentDataStore)

    /**
     * Pending-download recovery across process recreation for both file
     * download surfaces (directory rows and the single-file viewer).
     */
    val pendingDownloadPrefs: PendingDownloadPrefs = PendingDownloadPrefs(appContext.gotchagentDataStore)
    /**
     * Browse-tree expanded directories, per hub+session (web sessionStorage
     * `gotchagent-dir-expanded` twin); own DataStore — expand toggles are bursty
     * writes (chat-drafts precedent).
     */
    val directoryExpandPrefs: DirectoryExpandPrefs = DirectoryExpandPrefs(appContext.filesDirExpandDataStore)

    /**
     * Markdown preview/source choice for the file viewer (web localStorage
     * `gotchagent.filePreview.markdownMode.v1` twin), app-wide like the web.
     */
    val markdownPreviewPrefs: MarkdownPreviewPrefs = MarkdownPreviewPrefs(appContext.gotchagentDataStore)

    /** Language choice (B-M5a: applied via per-app locales; Settings writes it). */
    val languagePrefs: LanguagePrefs = LanguagePrefs(appContext.gotchagentDataStore)

    /** Export-dialog format choice (web localStorage twin; sessions feature reads it). */
    val sessionExportFormatStore: SessionExportFormatStore =
        DataStoreSessionExportFormatStore(appContext.gotchagentDataStore)

    /**
     * Eagerly-cached language for non-composable surfaces (B-M5a): FCM
     * notifications and WorkManager updates resolve strings from the
     * application context, which appcompat's per-app locales do not retarget
     * on API < 33 — they wrap it via `localizedForAppLanguage` instead. May
     * briefly read [AppLanguage.SYSTEM] on a cold process before the first
     * DataStore emission (a system-locale notification once — benign).
     */
    val appLanguage: StateFlow<AppLanguage> = languagePrefs.language
        .stateIn(scope, SharingStarted.Eagerly, AppLanguage.SYSTEM)

    private val mutableAuthTerminals = MutableSharedFlow<AuthTerminal>(extraBufferCapacity = 16)

    /**
     * Terminal auth failures for any hub (re-pair required). Fired by OkHttp
     * worker threads via [authEvents]; navigation collects and routes to the
     * pairing screen with an explanatory banner.
     */
    val authTerminals: SharedFlow<AuthTerminal> = mutableAuthTerminals.asSharedFlow()

    /** The [AuthEvents] sink every [HubSession][app.gotchagent.data.HubSession] gets. */
    val authEvents: AuthEvents = AuthEvents { hubUrl, reason ->
        mutableAuthTerminals.tryEmit(AuthTerminal(hubUrl, reason))
    }

    /**
     * The most recent unconsumed `gotchagent://bind` deep link.
     * MainActivity posts (cold start + onNewIntent); the pairing screen
     * consumes and clears.
     */
    val pendingBindLink = MutableStateFlow<BindLink?>(null)

    /**
     * Session id from a tapped push notification, waiting for navigation
     * (the internal intent route — no public URI). MainActivity posts;
     * `GotchAgentNavigation` consumes, clears, and opens the chat.
     */
    val pendingOpenSessionId = MutableStateFlow<String?>(null)

    /**
     * The session id of the currently composed chat screen, or null. Feeds
     * the FCM suppress-when-open rule (`shouldSuppressPush`): while that
     * exact session is on screen in the foreground, the in-app SSE stream
     * already shows the event, so no OS notification is posted for it.
     */
    val openChatSessionId = MutableStateFlow<String?>(null)

    /** One-line banner for the pairing screen ("signed out because …"). */
    val pairingNotice = MutableStateFlow<String?>(null)

    /**
     * Bare client for the pre-pairing endpoints (`GET /health`,
     * `POST /api/auth`, passkey sign-in) — no interceptors: there are no
     * credentials yet.
     */
    private val pairingHttpClient: OkHttpClient = OkHttpClient.Builder()
        .dns(app.gotchagent.data.net.Ipv4PreferredDns.INSTANCE)
        .followRedirects(false)
        .followSslRedirects(false)
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    /** Builds the pairing probe for a candidate hub URL (normalized upstream). */
    val pairingClientFactory: PairingClientFactory = PairingClientFactory { hubUrl ->
        val api = GotchAgentApi(hubUrl = hubUrl, client = pairingHttpClient)
        object : PairingClient {
            override suspend fun health(): HubHealthResponse = api.health()
            override suspend fun authenticate(accessToken: String): AuthResponse =
                api.authenticate(accessToken)
            override suspend fun passkeyLoginVerify(response: JsonObject): PasskeyLoginResponse =
                api.passkeyLoginVerify(response)
        }
    }

    // ------------------------------------------------------------ push (B-M4a) --

    /** Authed per-hub API access for background push work (no HubGraph needed). */
    val pushHubAccess: PushHubAccess = PushHubAccess(hubRegistry, credentialStore, authEvents)

    /** Executes notification actions with active-hub-first resolution. */
    val pushActionRunner: PushActionRunner = PushActionRunner(pushHubAccess)

    /**
     * FCM device registration fan-out: every paired hub gets this install's
     * token and persisted encryption identity (`POST /api/devices/register`).
     * All entry points no-op when Firebase isn't configured
     * ([PushBinding.currentToken] returns null).
     */
    val pushIdentityManager = PushIdentityManager(EncryptedPrefsPushIdentityStore(appContext))
    val pushMessageDecoder = PushMessageDecoder(pushIdentityManager::existingKey)

    val deviceRegistrar: DeviceRegistrar = DeviceRegistrar(
        registry = hubRegistry,
        gateway = ApiPushDeviceGateway(pushHubAccess),
        tokenSource = { PushBinding.currentToken(appContext) },
        identities = { withContext(Dispatchers.IO) { pushIdentityManager.getOrCreate() } },
        retryScheduler = { hubUrl -> RegisterDeviceWorker.enqueueRetry(appContext, hubUrl) },
        scope = scope,
    )

    /** `onNewToken` hook: waits for the roster load, then re-registers everywhere. */
    fun onPushTokenRotated(token: String) {
        scope.launch {
            awaitReady()
            deviceRegistrar.onNewToken(token)
        }
    }

    /** Suspends until the persisted hub roster is loaded (workers, FCM paths). */
    suspend fun awaitReady() {
        ready.first { it }
    }

    // --------------------------------------------------------------------------

    private val mutableActiveHubGraph = MutableStateFlow<HubGraph?>(null)

    /** Per-active-hub graph; null while unpaired. Recreated on hub switch. */
    val activeHubGraph: StateFlow<HubGraph?> = mutableActiveHubGraph.asStateFlow()

    private val mutableReady = MutableStateFlow(false)

    /** False until the persisted hub roster is loaded (gate the first frame). */
    val ready: StateFlow<Boolean> = mutableReady.asStateFlow()

    /** Idempotent-enough for the single Application.onCreate call site. */
    fun start() {
        scope.launch {
            try {
                shareInbox.load()
            } catch (_: Exception) {
                shareIntakeFailed.value = true
            }
            hubRegistry.load()
            mutableReady.value = true
            // Roster is loaded: the registrar's first emission re-registers
            // every persisted hub (cheap upsert), then fresh pairings as added.
            deviceRegistrar.start()
            var currentActiveUrl: String? = null
            hubRegistry.state.collect { registryState ->
                val nextActiveUrl = registryState.activeHubUrl
                val fallbacks = nextActiveUrl?.let { registryState.fallbackUrlsFor(it) }.orEmpty()
                if (nextActiveUrl != currentActiveUrl || (nextActiveUrl != null && mutableActiveHubGraph.value == null)) {
                    currentActiveUrl = nextActiveUrl
                    swapActiveHub(nextActiveUrl, fallbacks)
                } else {
                    mutableActiveHubGraph.value?.endpointRouter?.updateFallbacks(fallbacks)
                }
            }
        }
    }

    /**
     * Removes [hubUrl]'s pairing: FCM registration deleted best-effort (must
     * happen first, while this hub's JWT still works — afterwards nothing
     * could ever authenticate the DELETE), then credentials wiped and the
     * roster entry dropped (the registry auto-activates the next hub, or
     * none). The active [HubGraph] swap follows via the registry observer.
     */
    suspend fun signOut(hubUrl: String) {
        withTimeoutOrNull(UNREGISTER_TIMEOUT_MS) { deviceRegistrar.unregisterHub(hubUrl) }
        withContext(Dispatchers.IO) { credentialStore.delete(hubUrl) }
        hubRegistry.removeHub(hubUrl)
    }

    /** Sequential by construction: only the [start] collector calls this. */
    private suspend fun swapActiveHub(activeHubUrl: String?, fallbackUrls: List<String> = emptyList()) {
        val previous = mutableActiveHubGraph.value
        previous?.lastSeenStore?.flushPersistence()
        previous?.messageWindows?.flush()
        previous?.close()
        mutableActiveHubGraph.value = activeHubUrl?.let { hubUrl ->
            HubGraph(
                hubUrl = hubUrl,
                credentialStore = credentialStore,
                authEvents = authEvents,
                context = appContext,
                fallbackUrls = fallbackUrls,
            ).also { graph ->
                // A hub activated while backgrounded must not burn retries.
                if (!isForeground) graph.setLifecycleForeground(false)
            }
        }
    }

    @Volatile private var isForeground = true

    /** Current process foreground state (FCM suppress-when-open check). */
    val foreground: Boolean get() = isForeground

    /**
     * Process lifecycle input (`ProcessLifecycleOwner` via `GotchAgentApp`):
     * forwarded to the active hub's SSE engine (retry deferral / stale-socket
     * rebuild) and visibility reporter (`POST /api/visibility`).
     */
    fun setForeground(foreground: Boolean) {
        isForeground = foreground
        mutableActiveHubGraph.value?.setLifecycleForeground(foreground)
    }

    private companion object {
        /**
         * Sign-out unregister is best-effort: bounded so a dead hub cannot
         * hang the sign-out UX. A leaked registration self-heals hub-side
         * (FCM reports the token dead after uninstall / token rotation).
         */
        const val UNREGISTER_TIMEOUT_MS = 5_000L
    }
}
