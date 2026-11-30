package com.diid.stayflow.support

import com.diid.stayflow.support.adapter.outbound.captcha.GoogleRecaptchaVerifier
import com.diid.stayflow.support.application.port.outbound.TrialRequestCaptchaVerdict
import com.fasterxml.jackson.databind.ObjectMapper
import com.sun.net.httpserver.HttpServer
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.net.InetSocketAddress
import java.net.URI
import java.net.URLDecoder
import java.nio.charset.StandardCharsets

class GoogleRecaptchaVerifierTest {
    private var server: HttpServer? = null
    private val received = mutableListOf<Map<String, String>>()

    @AfterEach fun stop() {
        server?.stop(0)
        server = null
    }

    /** Local stand-in for `siteverify` answering [body] with [status]. */
    private fun verifier(
        status: Int,
        body: String,
        secret: String = "secret",
        hostnames: Set<String> = setOf("room.diid.vn"),
    ): GoogleRecaptchaVerifier {
        val http = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        http.createContext("/siteverify") { exchange ->
            val form = exchange.requestBody.use { String(it.readAllBytes(), StandardCharsets.UTF_8) }
            received +=
                form.split('&').associate {
                    val (k, v) = it.split('=', limit = 2)
                    k to URLDecoder.decode(v, StandardCharsets.UTF_8)
                }
            val bytes = body.toByteArray()
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        http.start()
        server = http
        return GoogleRecaptchaVerifier(
            secret,
            hostnames,
            0.5,
            ObjectMapper(),
            URI.create("http://127.0.0.1:${http.address.port}/siteverify"),
        )
    }

    @Test fun `a solved checkbox from an allowed host passes and sends secret and token`() {
        val verdict = verifier(200, """{"success":true,"hostname":"ROOM.diid.vn"}""").verify("tok+en")
        assertEquals(TrialRequestCaptchaVerdict.PASSED, verdict)
        assertEquals(mapOf("secret" to "secret", "response" to "tok+en"), received.single())
    }

    @Test fun `a failed, foreign-host or low-score token is rejected`() {
        assertEquals(
            TrialRequestCaptchaVerdict.REJECTED,
            verifier(200, """{"success":false,"error-codes":["timeout-or-duplicate"]}""").verify("t"),
        )
        stop()
        assertEquals(TrialRequestCaptchaVerdict.REJECTED, verifier(200, """{"success":true,"hostname":"evil.test"}""").verify("t"))
        stop()
        assertEquals(
            TrialRequestCaptchaVerdict.REJECTED,
            verifier(200, """{"success":true,"hostname":"room.diid.vn","score":0.3}""").verify("t"),
        )
        stop()
        assertEquals(
            TrialRequestCaptchaVerdict.PASSED,
            verifier(200, """{"success":true,"hostname":"any.test","score":0.9}""", hostnames = emptySet()).verify("t"),
        )
    }

    @Test fun `missing secret, bad secret, provider error or garbage fails closed`() {
        assertEquals(TrialRequestCaptchaVerdict.UNAVAILABLE, verifier(200, """{"success":true}""", secret = "").verify("t"))
        assertTrue(received.isEmpty())
        stop()
        assertEquals(
            TrialRequestCaptchaVerdict.UNAVAILABLE,
            verifier(200, """{"success":false,"error-codes":["invalid-input-secret"]}""").verify("t"),
        )
        stop()
        assertEquals(TrialRequestCaptchaVerdict.UNAVAILABLE, verifier(500, "{}").verify("t"))
        stop()
        assertEquals(TrialRequestCaptchaVerdict.UNAVAILABLE, verifier(200, "<html>").verify("t"))
        stop()
        val unreachable = GoogleRecaptchaVerifier("secret", emptySet(), 0.5, ObjectMapper(), URI.create("http://127.0.0.1:1/siteverify"))
        assertEquals(TrialRequestCaptchaVerdict.UNAVAILABLE, unreachable.verify("t"))
    }
}
