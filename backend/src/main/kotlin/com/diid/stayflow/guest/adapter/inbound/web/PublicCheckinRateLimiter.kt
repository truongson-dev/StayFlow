package com.diid.stayflow.guest.adapter.inbound.web

import com.diid.stayflow.guest.application.result.GuestOperationException
import com.diid.stayflow.guest.application.result.GuestOperationFailureKind
import jakarta.servlet.http.HttpServletRequest
import java.time.Clock
import java.util.concurrent.ConcurrentHashMap

/**
 * In-memory fixed-window limiter for the anonymous check-in endpoints, keyed by accommodation, action and client
 * address (nginx's `X-Real-IP`, else the socket address). Hotel Wi-Fi puts many guests behind one address, so the
 * limits are generous; they only stop scripted floods. Counters are per instance and vanish on restart.
 */
class PublicCheckinRateLimiter(
    private val clock: Clock,
    private val windowSeconds: Long,
    private val limits: Map<Action, Int>,
) {
    enum class Action {
        CREATE_GROUP,
    }

    private data class Window(
        val startedAt: Long,
        val count: Int,
    )

    private val windows = ConcurrentHashMap<String, Window>()

    fun acquire(
        accommodationId: String,
        action: Action,
        request: HttpServletRequest,
    ) {
        val limit = limits.getValue(action)
        val now = clock.millis()
        val windowMillis = windowSeconds * 1000
        if (windows.size >= MAX_KEYS) windows.entries.removeIf { now - it.value.startedAt >= windowMillis }
        val key = "$accommodationId|$action|${client(request)}"
        val window =
            windows.compute(key) { _, current ->
                if (current == null || now - current.startedAt >= windowMillis) Window(now, 1) else current.copy(count = current.count + 1)
            }!!
        if (window.count > limit) {
            val retryAfter = maxOf(1L, (window.startedAt + windowMillis - now + 999) / 1000)
            throw GuestOperationException(
                "GUEST_RATE_LIMITED",
                GuestOperationFailureKind.TOO_MANY_REQUESTS,
                "Too many requests; try again later",
                mapOf("retryAfterSeconds" to retryAfter),
            )
        }
    }

    private fun client(request: HttpServletRequest): String =
        request.getHeader("X-Real-IP")?.trim()?.takeIf { it.isNotEmpty() && it.length <= 64 } ?: request.remoteAddr.orEmpty()

    private companion object {
        const val MAX_KEYS = 10_000
    }
}
