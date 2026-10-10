package com.diid.stayflow.communication

import com.diid.stayflow.communication.adapter.outbound.push.ApplePttPushTransport
import com.diid.stayflow.communication.domain.model.PttDevice
import com.fasterxml.jackson.databind.ObjectMapper
import com.nimbusds.jose.crypto.ECDSAVerifier
import com.nimbusds.jwt.SignedJWT
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.Mockito.doAnswer
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.`when`
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.security.KeyPairGenerator
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.Base64
import java.util.concurrent.CompletableFuture

class ApplePttPushTransportTest {
    private val now = Instant.parse("2026-10-08T10:00:00Z")
    private val json = ObjectMapper()
    private val http = mock(HttpClient::class.java)
    private val key =
        KeyPairGenerator
            .getInstance("EC")
            .apply {
                initialize(ECGenParameterSpec("secp256r1"))
            }.generateKeyPair()
    private val pem =
        "-----BEGIN PRIVATE KEY-----\n" + // gitleaks:allow - PEM armor for a key generated at test runtime.
            Base64.getEncoder().encodeToString(key.private.encoded) +
            "\n-----END PRIVATE KEY-----"

    private fun transport(enabled: Boolean = true) =
        ApplePttPushTransport(
            enabled,
            "team",
            "key",
            Base64.getEncoder().encodeToString(pem.toByteArray()),
            "com.diid.stayflow",
            json,
            Clock.fixed(now, ZoneOffset.UTC),
            http,
        )

    private fun device(staff: String = "staff") =
        PttDevice(
            "hotel",
            "channel",
            staff,
            "installation",
            PttDevice.uuid("hotel", "channel"),
            "ab".repeat(32),
            now.plusSeconds(3600),
            true,
            now,
        )

    @Suppress("UNCHECKED_CAST")
    private fun respond(
        status: Int,
        reason: String = "",
    ): MutableList<HttpRequest> {
        val requests = mutableListOf<HttpRequest>()
        val response = mock(HttpResponse::class.java) as HttpResponse<String>
        `when`(response.statusCode()).thenReturn(status)
        `when`(response.body()).thenReturn(json.writeValueAsString(mapOf("reason" to reason)))
        doAnswer { invocation ->
            requests.add(invocation.getArgument(0))
            CompletableFuture.completedFuture(response)
        }.`when`(http)
            .sendAsync(any(HttpRequest::class.java), any<HttpResponse.BodyHandler<String>>())
        return requests
    }

    @Test
    fun `signed requests use PTT topic and reject stale queued audio`() {
        val requests = respond(200)
        val adapter = transport()
        val first = device()
        // Installation IDs can collide across different staff; results remain distinct.
        val second = device("other")
        val outcomes = adapter.send(listOf(first, second), "Reception", "session", "wake")
        assertEquals(setOf(first.deliveryId, second.deliveryId), outcomes.keys)
        assertTrue(outcomes.values.all { it.accepted })
        val request = requests.first()
        assertEquals("api.push.apple.com", request.uri().host)
        assertEquals("/3/device/" + first.token, request.uri().path)
        assertEquals("com.diid.stayflow.voip-ptt", request.headers().firstValue("apns-topic").get())
        assertEquals("pushtotalk", request.headers().firstValue("apns-push-type").get())
        assertEquals("10", request.headers().firstValue("apns-priority").get())
        assertEquals("0", request.headers().firstValue("apns-expiration").get())
        val jwt =
            SignedJWT.parse(
                request
                    .headers()
                    .firstValue("authorization")
                    .get()
                    .removePrefix("bearer "),
            )
        assertTrue(jwt.verify(ECDSAVerifier(key.public as ECPublicKey)))
        assertEquals("team", jwt.jwtClaimsSet.issuer)
        assertEquals("key", jwt.header.keyID)
        assertEquals(now, jwt.jwtClaimsSet.issueTime.toInstant())
        val payload = json.readTree(adapter.payload(first, "Reception", "session", "wake"))
        assertEquals(1, payload["aps"]["content-available"].asInt())
        assertEquals(first.channelUuid, payload["channelUUID"].asText())
        assertEquals("wake", payload["wakeId"].asText())
        assertFalse(payload.has("token"))
    }

    @Test
    fun `only provider invalid-token outcomes revoke a registration`() {
        for (
        (status, reason, permanent) in
        listOf(
            Triple(410, "Unregistered", true),
            Triple(400, "BadDeviceToken", true),
            Triple(403, "InvalidProviderToken", false),
            Triple(429, "TooManyRequests", false),
        )
        ) {
            respond(status, reason)
            val result =
                transport().send(listOf(device()), "Reception", "session", "wake").values.single()
            assertFalse(result.accepted)
            assertEquals(permanent, result.permanentFailure)
        }
    }

    @Test
    fun `disabled transport never connects to APNs`() {
        assertFalse(
            transport(false)
                .send(listOf(device()), "Reception", "session", "wake")
                .values
                .single()
                .accepted,
        )
        verifyNoInteractions(http)
    }
}
