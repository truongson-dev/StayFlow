package com.diid.stayflow.authentication.adapter.inbound.web.security

import com.diid.stayflow.authentication.domain.model.GuestDeviceSession
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.ResponseCookie
import java.net.URI
import java.security.MessageDigest

/** Cookie and CSRF transport policy. Trust the configured PWA origin, never caller-controlled forwarded headers. */
class GuestDeviceCookiePolicy(
    configuredUrl: String,
) {
    val origin: String
    val cookieName: String

    init {
        val uri = URI(configuredUrl)
        require(
            uri.scheme in setOf("https", "http") && !uri.host.isNullOrBlank() && uri.rawUserInfo == null && uri.rawQuery == null &&
                uri.rawFragment == null,
        )
        require(uri.scheme == "https" || uri.host.lowercase() in setOf("localhost", "127.0.0.1", "::1", "[::1]")) {
            "Guest device cookies require HTTPS outside loopback development"
        }
        val port = uri.port.takeIf { it != -1 && !(uri.scheme == "https" && it == 443) && !(uri.scheme == "http" && it == 80) }
        origin = "${uri.scheme}://${uri.host.lowercase()}" + (port?.let { ":$it" } ?: "")
        val digest = MessageDigest.getInstance("SHA-256").digest(origin.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
        cookieName = "__Host-stayflow-guest-${digest.take(16)}"
    }

    fun selected(request: HttpServletRequest): Boolean = request.getHeader(HEADER) == "1"

    fun token(request: HttpServletRequest): String? =
        request.cookies
            ?.filter { it.name == cookieName }
            ?.singleOrNull()
            ?.value

    fun allowed(request: HttpServletRequest): Boolean =
        selected(request) && request.getHeader("Sec-Fetch-Site") != "cross-site" &&
            (request.getHeader("Origin")?.let { it == origin } ?: (request.method in setOf("GET", "HEAD", "OPTIONS")))

    fun cookie(token: String) = builder(token).maxAge(GuestDeviceSession.LIFETIME).build().toString()

    fun clearCookie() = builder("").maxAge(0).build().toString()

    private fun builder(token: String) =
        ResponseCookie
            .from(cookieName, token)
            .httpOnly(true)
            .secure(true)
            .sameSite("Lax")
            .path("/")

    fun denied(response: HttpServletResponse) {
        response.status = 403
        response.contentType = "application/json"
        response.setHeader("Cache-Control", "no-store")
        response.writer.write("{\"code\":\"PERMISSION_DENIED\",\"message\":\"Guest browser request was refused\"}")
    }

    companion object {
        const val HEADER = "X-StayFlow-Guest"
        const val PATH = "/api/authentication/guest-device-session"
    }
}
