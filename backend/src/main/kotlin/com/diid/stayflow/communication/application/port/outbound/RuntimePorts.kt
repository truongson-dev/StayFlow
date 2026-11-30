package com.diid.stayflow.communication.application.port.outbound
import com.diid.stayflow.communication.domain.model.VoiceSession
import java.time.Instant

data class VoiceProviderCredentials(
    val serverUrl: String,
    val roomName: String,
    val identity: String,
    val accessToken: String,
    val expiresAt: Instant,
)

interface VoiceMedia {
    fun requireAvailable()

    fun issue(session: VoiceSession): VoiceProviderCredentials

    fun participants(channelId: String): Set<String>

    fun remove(
        channelId: String,
        identity: String,
    )
}

fun interface VoiceWebhookVerification {
    fun verify(
        body: ByteArray,
        authorization: String,
    ): String?
}

/** A voice join the server refused. It carries ids and the failure code only, never a name or a token. */
fun interface VoiceJoinRejections {
    fun report(
        channelId: String,
        actorKind: String,
        code: String,
    )
}

fun interface RuntimeTelemetry {
    fun failed(
        stage: String,
        resourceId: String,
        code: String,
    )
}
