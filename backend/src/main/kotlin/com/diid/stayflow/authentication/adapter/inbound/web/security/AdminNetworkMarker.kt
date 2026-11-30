package com.diid.stayflow.authentication.adapter.inbound.web.security

import jakarta.servlet.http.HttpServletRequest
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.util.Collections

/**
 * Tells whether a request arrived through the private admin network. The edge proxy of that network adds the shared
 * secret as the [HEADER] header, and the public edge removes the header from every request, so only the private path can
 * carry it. The secret is compared in constant time, and a header repeated in one request counts as absent.
 *
 * Without a secret nothing is admitted. [unenforced] admits every request: it exists for a development or staging
 * deployment only, and the bootstrap decides whether a deployment may use it.
 */
class AdminNetworkMarker private constructor(
    private val secretDigest: ByteArray?,
    private val enforced: Boolean,
) {
    fun admits(request: HttpServletRequest): Boolean = !enforced || presented(request)

    private fun presented(request: HttpServletRequest): Boolean {
        val expected = secretDigest ?: return false
        val values = Collections.list(request.getHeaders(HEADER))
        // Digesting both sides first makes the comparison independent of the length of what the caller sent.
        return values.size == 1 && MessageDigest.isEqual(digest(values.single()), expected)
    }

    companion object {
        const val HEADER = "X-StayFlow-Edge"

        /** A blank [secret] admits nobody, so a deployment that forgot it keeps Admin unreachable instead of open. */
        fun enforced(secret: String?) = AdminNetworkMarker(secret?.takeIf(String::isNotBlank)?.let(::digest), enforced = true)

        fun unenforced() = AdminNetworkMarker(null, enforced = false)

        private fun digest(value: String) = MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))
    }
}
