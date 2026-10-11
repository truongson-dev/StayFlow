package com.diid.stayflow.communication.adapter.outbound.push

import com.diid.stayflow.communication.application.port.outbound.PttPushTransport
import com.diid.stayflow.communication.application.port.outbound.PttSendResult
import com.diid.stayflow.communication.domain.model.PttDevice
import com.fasterxml.jackson.databind.ObjectMapper
import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.ECDSASigner
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.security.KeyFactory
import java.security.interfaces.ECPrivateKey
import java.security.spec.PKCS8EncodedKeySpec
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.Base64
import java.util.Date
import java.util.concurrent.TimeUnit

/** HTTP/2 APNs transport for PTT only; ordinary alerts remain in Notification/FCM. */
class ApplePttPushTransport(
    private val enabled: Boolean,
    private val teamId: String,
    private val keyId: String,
    private val privateKeyBase64: String,
    private val bundleId: String,
    private val json: ObjectMapper,
    private val clock: Clock,
    private val http: HttpClient =
        HttpClient
            .newBuilder()
            .version(HttpClient.Version.HTTP_2)
            .connectTimeout(Duration.ofSeconds(1))
            .build(),
) : PttPushTransport {
    @Volatile private var cached: Pair<Instant, String>? = null

    override fun available() =
        enabled &&
            teamId.isNotBlank() &&
            keyId.isNotBlank() &&
            privateKeyBase64.isNotBlank() &&
            bundleId.isNotBlank()

    @Synchronized
    private fun authorization(): String {
        val now = clock.instant()
        cached
            ?.takeIf { now.isBefore(it.first.plusSeconds(1200)) }
            ?.let {
                return it.second
            }
        val pem =
            String(Base64.getDecoder().decode(privateKeyBase64))
                .replace("-----BEGIN PRIVATE KEY-----", "")
                .replace("-----END PRIVATE KEY-----", "")
                .replace(Regex("\\s+"), "")
        val key =
            KeyFactory
                .getInstance("EC")
                .generatePrivate(PKCS8EncodedKeySpec(Base64.getDecoder().decode(pem)))
                as ECPrivateKey
        val jwt =
            SignedJWT(
                JWSHeader.Builder(JWSAlgorithm.ES256).keyID(keyId).build(),
                JWTClaimsSet
                    .Builder()
                    .issuer(teamId)
                    .issueTime(Date.from(now))
                    .build(),
            )
        jwt.sign(ECDSASigner(key))
        return jwt.serialize().also { cached = now to it }
    }

    fun payload(
        device: PttDevice,
        speaker: String,
        identity: String,
        wakeId: String,
    ) = json.writeValueAsString(
        mapOf(
            "aps" to mapOf("content-available" to 1),
            "channelUUID" to device.channelUuid,
            "speaker" to speaker.take(160),
            "participantIdentity" to identity,
            "wakeId" to wakeId,
        ),
    )

    override fun send(
        devices: List<PttDevice>,
        speakerName: String,
        participantIdentity: String,
        wakeId: String,
    ): Map<String, PttSendResult> {
        if (!available()) return devices.associate { it.deliveryId to PttSendResult(false) }
        val auth =
            runCatching {
                authorization()
            }.getOrElse {
                return devices.associate { it.deliveryId to PttSendResult(false) }
            }
        val pending =
            devices.map { device ->
                val request =
                    HttpRequest
                        .newBuilder(
                            URI.create("https://api.push.apple.com/3/device/" + device.token),
                        ).timeout(Duration.ofMillis(1500))
                        .header("authorization", "bearer $auth")
                        .header("apns-topic", "$bundleId.voip-ptt")
                        .header("apns-push-type", "pushtotalk")
                        .header("apns-priority", "10")
                        .header("apns-expiration", "0")
                        .POST(
                            HttpRequest.BodyPublishers.ofString(
                                payload(device, speakerName, participantIdentity, wakeId),
                            ),
                        ).build()
                device to
                    http.sendAsync(request, HttpResponse.BodyHandlers.ofString()).handle { response, error ->
                        if (error != null || response == null) {
                            PttSendResult(false)
                        } else {
                            PttSendResult(
                                response.statusCode() == 200,
                                response.statusCode() == 410 ||
                                    (
                                        response.statusCode() == 400 &&
                                            runCatching {
                                                json
                                                    .readTree(response.body())
                                                    .path("reason")
                                                    .asText() in
                                                    setOf("BadDeviceToken", "DeviceTokenNotForTopic")
                                            }.getOrDefault(false)
                                    ),
                            )
                        }
                    }
            }
        // A slow receiver never serializes the whole channel or holds the talk button indefinitely.
        val deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(1700)
        return pending.associate { (device, future) ->
            device.deliveryId to
                runCatching {
                    future.get(maxOf(1, deadline - System.nanoTime()), TimeUnit.NANOSECONDS)
                }.getOrElse {
                    future.cancel(true)
                    PttSendResult(false)
                }
        }
    }
}
