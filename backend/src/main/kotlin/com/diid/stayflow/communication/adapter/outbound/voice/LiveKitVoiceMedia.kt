package com.diid.stayflow.communication.adapter.outbound.voice
import com.diid.stayflow.communication.application.port.outbound.VoiceMedia
import com.diid.stayflow.communication.application.port.outbound.VoiceProviderCredentials
import com.diid.stayflow.communication.application.port.outbound.VoiceWebhookVerification
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.model.VoiceSession
import com.fasterxml.jackson.databind.ObjectMapper
import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.MACSigner
import com.nimbusds.jose.crypto.MACVerifier
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.security.MessageDigest
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.Base64
import java.util.Date

/** Every way the LiveKit provider can be missing, unreachable or unwilling shows clients the same code. */
private const val VOICE_UNAVAILABLE = "COMMUNICATION_VOICE_UNAVAILABLE"

class LiveKitVoiceMedia(
    private val url: String,
    private val apiKey: String,
    private val apiSecret: String,
    private val json: ObjectMapper,
    private val clock: Clock,
    private val http: HttpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build(),
    internalUrl: String = "",
) : VoiceMedia,
    VoiceWebhookVerification {
    private val apiUrl = internalUrl.ifBlank { url }

    override fun requireAvailable() {
        requireProviderAvailable()
        communicationRequire(
            url.isNotBlank(),
            CommunicationFailureKind.UNAVAILABLE,
            "LiveKit public URL is not configured",
            VOICE_UNAVAILABLE,
        )
    }

    private fun requireProviderAvailable() {
        communicationRequire(
            apiUrl.isNotBlank() && apiKey.isNotBlank() && apiSecret.length >= 32,
            CommunicationFailureKind.UNAVAILABLE,
            "LiveKit is not configured",
            VOICE_UNAVAILABLE,
        )
    }

    fun room(channelId: String) = "stayflow-" + Base64.getUrlEncoder().withoutPadding().encodeToString(channelId.toByteArray())

    private fun token(
        subject: String?,
        grants: Map<String, Any>,
        expires: Instant,
    ): String {
        requireProviderAvailable()
        val builder =
            JWTClaimsSet
                .Builder()
                .issuer(
                    apiKey,
                ).issueTime(
                    Date.from(clock.instant()),
                ).notBeforeTime(Date.from(clock.instant().minusSeconds(5)))
                .expirationTime(Date.from(expires))
                .claim("video", grants)
        if (subject != null) builder.subject(subject)
        val signed = SignedJWT(JWSHeader(JWSAlgorithm.HS256), builder.build())
        signed.sign(MACSigner(apiSecret.toByteArray()))
        return signed.serialize()
    }

    override fun issue(session: VoiceSession): VoiceProviderCredentials {
        requireAvailable()
        return VoiceProviderCredentials(
            url,
            room(session.channelId),
            session.providerIdentity,
            token(
                session.providerIdentity,
                mapOf(
                    "roomJoin" to true,
                    "room" to room(session.channelId),
                    "canPublish" to true,
                    "canSubscribe" to true,
                    "canPublishData" to false,
                    "canPublishSources" to listOf("microphone"),
                ),
                session.tokenExpiresAt,
            ),
            session.tokenExpiresAt,
        )
    }

    private fun call(
        method: String,
        channelId: String,
        body: Map<String, Any>,
    ): com.fasterxml.jackson.databind.JsonNode {
        requireProviderAvailable()
        val endpoint =
            apiUrl.replaceFirst("ws://", "http://").replaceFirst("wss://", "https://").trimEnd('/') + "/twirp/livekit.RoomService/" + method
        val request =
            HttpRequest
                .newBuilder(URI.create(endpoint))
                .timeout(Duration.ofSeconds(5))
                .header("Content-Type", "application/json")
                .header(
                    "Authorization",
                    "Bearer " + token(null, mapOf("roomAdmin" to true, "room" to room(channelId)), clock.instant().plusSeconds(60)),
                ).POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
                .build()
        val response =
            try {
                http.send(request, HttpResponse.BodyHandlers.ofString())
            } catch (_: Exception) {
                throw CommunicationFailure(VOICE_UNAVAILABLE, CommunicationFailureKind.UNAVAILABLE, "LiveKit request failed")
            }
        if (response.statusCode() == 404) return json.createObjectNode()
        communicationRequire(
            response.statusCode() in 200..299,
            CommunicationFailureKind.UNAVAILABLE,
            "LiveKit request rejected",
            VOICE_UNAVAILABLE,
        )
        return json.readTree(response.body())
    }

    override fun participants(channelId: String): Set<String> =
        call("ListParticipants", channelId, mapOf("room" to room(channelId)))
            .path("participants")
            .map {
                it.path("identity").asText()
            }.toSet()

    override fun remove(
        channelId: String,
        identity: String,
    ) {
        call(
            "RemoveParticipant",
            channelId,
            mapOf(
                "room" to room(channelId),
                "identity" to identity,
            ),
        )
    }

    override fun verify(
        body: ByteArray,
        authorization: String,
    ): String? {
        requireProviderAvailable()
        try {
            val jwt = SignedJWT.parse(authorization.removePrefix("Bearer ").trim())
            val claims = jwt.jwtClaimsSet
            val digest = MessageDigest.getInstance("SHA-256").digest(body)
            communicationRequire(
                jwt.header.algorithm == JWSAlgorithm.HS256 && jwt.verify(MACVerifier(apiSecret.toByteArray())) && claims.issuer == apiKey &&
                    claims.expirationTime?.toInstant()?.isAfter(clock.instant()) == true &&
                    claims.notBeforeTime?.toInstant()?.isAfter(clock.instant().plusSeconds(5)) != true &&
                    MessageDigest.isEqual(Base64.getDecoder().decode(claims.getStringClaim("sha256")), digest),
                CommunicationFailureKind.UNAUTHENTICATED,
                "Invalid LiveKit webhook",
            )
            val event = json.readTree(body)
            val roomName = event.path("room").path("name").asText()
            if (!roomName.startsWith("stayflow-")) return null
            return String(Base64.getUrlDecoder().decode(roomName.removePrefix("stayflow-")))
        } catch (e: CommunicationFailure) {
            throw e
        } catch (_: Exception) {
            throw CommunicationFailure("COMMUNICATION_UNAUTHENTICATED", CommunicationFailureKind.UNAUTHENTICATED, "Invalid LiveKit webhook")
        }
    }
}
