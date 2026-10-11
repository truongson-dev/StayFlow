package com.diid.stayflow.support.adapter.outbound.captcha

import com.diid.stayflow.support.application.port.outbound.TrialRequestCaptcha
import com.diid.stayflow.support.application.port.outbound.TrialRequestCaptchaVerdict
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.io.IOException
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.charset.StandardCharsets
import java.time.Duration

/**
 * Server-side reCAPTCHA check (`siteverify`). Fails closed: a blank secret, a timeout, a non-200 answer or a
 * secret Google does not accept is [TrialRequestCaptchaVerdict.UNAVAILABLE]. A solved token must also come from
 * one of [allowedHostnames] (when configured) and, for score-based keys, reach [minimumScore].
 */
class GoogleRecaptchaVerifier(
    private val secret: String,
    private val allowedHostnames: Set<String>,
    private val minimumScore: Double,
    private val json: ObjectMapper,
    private val endpoint: URI = URI.create("https://www.google.com/recaptcha/api/siteverify"),
    private val http: HttpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build(),
) : TrialRequestCaptcha {
    override fun verify(token: String): TrialRequestCaptchaVerdict {
        if (secret.isBlank()) return TrialRequestCaptchaVerdict.UNAVAILABLE
        val form = mapOf("secret" to secret, "response" to token)
        val request =
            HttpRequest
                .newBuilder(endpoint)
                .timeout(Duration.ofSeconds(5))
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(form.entries.joinToString("&") { (k, v) -> k + "=" + encode(v) }))
                .build()
        val response =
            try {
                http.send(request, HttpResponse.BodyHandlers.ofString())
            } catch (_: InterruptedException) {
                Thread.currentThread().interrupt()
                return TrialRequestCaptchaVerdict.UNAVAILABLE
            } catch (_: IOException) {
                return TrialRequestCaptchaVerdict.UNAVAILABLE
            }
        if (response.statusCode() != 200) return TrialRequestCaptchaVerdict.UNAVAILABLE
        val body =
            try {
                json.readTree(response.body())
            } catch (_: IOException) {
                return TrialRequestCaptchaVerdict.UNAVAILABLE
            }
        return verdict(body)
    }

    private fun verdict(body: JsonNode): TrialRequestCaptchaVerdict {
        if (!body.path("success").asBoolean(false)) {
            val errors = body.path("error-codes").map { it.asText() }.toSet()
            // Our own misconfiguration is not the visitor's fault: report it as an outage, not a failed check.
            return if (errors.any {
                    it in CONFIGURATION_ERRORS
                }
            ) {
                TrialRequestCaptchaVerdict.UNAVAILABLE
            } else {
                TrialRequestCaptchaVerdict.REJECTED
            }
        }
        if (allowedHostnames.isNotEmpty() && body.path("hostname").asText("").lowercase() !in allowedHostnames) {
            return TrialRequestCaptchaVerdict.REJECTED
        }
        val score = body.get("score")
        if (score != null && score.isNumber && score.asDouble() < minimumScore) return TrialRequestCaptchaVerdict.REJECTED
        return TrialRequestCaptchaVerdict.PASSED
    }

    private fun encode(value: String) = URLEncoder.encode(value, StandardCharsets.UTF_8)

    private companion object {
        val CONFIGURATION_ERRORS = setOf("missing-input-secret", "invalid-input-secret")
    }
}
