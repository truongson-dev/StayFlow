package com.diid.stayflow.communication

import com.diid.stayflow.communication.adapter.inbound.web.CommunicationExceptionHandler
import com.diid.stayflow.communication.adapter.inbound.web.LiveKitWebhookController
import com.diid.stayflow.communication.adapter.outbound.voice.LiveKitVoiceMedia
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.RuntimeTelemetry
import com.diid.stayflow.communication.application.service.ChannelAccessService
import com.diid.stayflow.communication.application.service.ReceiveVoiceWebhookService
import com.diid.stayflow.communication.application.service.ReconcileVoiceService
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.model.VoiceSession
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.MACSigner
import com.nimbusds.jose.crypto.MACVerifier
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import com.sun.net.httpserver.HttpServer
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import java.net.InetSocketAddress
import java.security.MessageDigest
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.Base64
import java.util.Date

class LiveKitWebhookTest {
    private val now = Instant.parse("2026-09-22T00:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val secret = "a".repeat(64)
    private val json = jacksonObjectMapper()
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    private var providerStatus = 200
    private val requests = mutableListOf<Pair<String, String>>()
    private val sessions = VoiceRuntimeTest.MemorySessions()
    private val work =
        object : CommunicationUnitOfWork {
            override fun <T> execute(block: () -> T) = block()

            override fun afterRollback(action: () -> Unit) {}
        }

    init {
        server.createContext("/twirp/livekit.RoomService/") { exchange ->
            requests += exchange.requestURI.path to exchange.requestHeaders.getFirst("Authorization")
            exchange.requestBody.readAllBytes()
            val response = "{\"participants\":[]}".toByteArray()
            exchange.sendResponseHeaders(providerStatus, response.size.toLong())
            exchange.responseBody.use { it.write(response) }
        }
        server.start()
    }

    private val internalUrl = "http://127.0.0.1:${server.address.port}"

    private fun media(publicUrl: String = "wss://voice.example.invalid") =
        LiveKitVoiceMedia(publicUrl, "test-key", secret, json, clock, internalUrl = internalUrl)

    private val provider = media()
    private val reconcile =
        ReconcileVoiceService(
            sessions,
            mock(ChannelRepository::class.java),
            mock(ChannelAccessService::class.java),
            provider,
            work,
            clock,
            RuntimeTelemetry { _, _, _ -> },
        )
    private val mvc =
        MockMvcBuilders
            .standaloneSetup(
                LiveKitWebhookController(ReceiveVoiceWebhookService(provider, reconcile)),
            ).setControllerAdvice(CommunicationExceptionHandler())
            .build()
    private val body = """{ "id":"event-1", "event":"participant_left", "room":{"name":"${provider.room("channel")}"} }""".toByteArray()

    @AfterEach fun stop() = server.stop(0)

    private fun signature(
        payload: ByteArray = body,
        key: String = secret,
        issuer: String = "test-key",
        expires: Instant = now.plusSeconds(60),
        notBefore: Instant = now.minusSeconds(5),
    ): String {
        val claims =
            JWTClaimsSet
                .Builder()
                .issuer(issuer)
                .expirationTime(Date.from(expires))
                .notBeforeTime(Date.from(notBefore))
                .claim("sha256", Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256").digest(payload)))
                .build()
        return SignedJWT(JWSHeader(JWSAlgorithm.HS256), claims).apply { sign(MACSigner(key)) }.serialize()
    }

    private fun deliver(
        payload: ByteArray = body,
        authorization: String = signature(),
    ) = mvc
        .perform(
            post("/api/communication/livekit/webhook")
                .contentType("application/webhook+json")
                .header("Authorization", authorization)
                .content(payload),
        ).andReturn()
        .response.status

    @Test fun `signed raw body and repeated delivery reconcile internally without creating sessions`() {
        assertEquals(204, deliver())
        assertEquals(204, deliver(authorization = "Bearer " + signature()))
        assertEquals(2, requests.size)
        assertTrue(sessions.rows.isEmpty())
        assertTrue(requests.all { it.first.endsWith("/ListParticipants") })
        val token = SignedJWT.parse(requests.first().second.removePrefix("Bearer "))
        assertTrue(token.verify(MACVerifier(secret)))
        assertEquals(true, token.jwtClaimsSet.getJSONObjectClaim("video")["roomAdmin"])
    }

    @Test fun `missing forged expired future or wrong issuer signatures are rejected before provider calls`() {
        for (authorization in listOf(
            "",
            "invalid",
            signature(key = "b".repeat(64)),
            signature(issuer = "other"),
            signature(expires = now),
            signature(notBefore = now.plusSeconds(60)),
        )) {
            assertEquals(401, deliver(authorization = authorization))
        }
        assertEquals(401, deliver(payload = body + " ".toByteArray()))
        assertTrue(requests.isEmpty())
    }

    @Test fun `provider failure returns retryable status and the same event succeeds after recovery`() {
        providerStatus = 503
        assertEquals(503, deliver())
        providerStatus = 200
        assertEquals(204, deliver())
        assertEquals(2, requests.size)
    }

    @Test fun `client credentials keep public URL while server API uses internal URL`() {
        val session = VoiceSession.join("s", "hotel", "channel", "staff", now, "s", now.plusSeconds(120))
        assertEquals("wss://voice.example.invalid", provider.issue(session).serverUrl)
        assertTrue(provider.participants("channel").isEmpty())
        assertEquals(1, requests.size)
    }

    @Test fun `internal webhook can run before public voice is enabled but client join remains unavailable`() {
        val internalOnly = media("")
        assertEquals("channel", internalOnly.verify(body, signature()))
        assertTrue(internalOnly.participants("channel").isEmpty())
        assertEquals(
            CommunicationFailureKind.UNAVAILABLE,
            assertThrows(CommunicationFailure::class.java) { internalOnly.requireAvailable() }.kind,
        )
    }

    @Test fun `existing deployments fall back to public URL for server API`() {
        val legacy = LiveKitVoiceMedia(internalUrl.replace("http://", "ws://"), "test-key", secret, json, clock)
        assertTrue(legacy.participants("channel").isEmpty())
        assertEquals(1, requests.size)
    }
}
