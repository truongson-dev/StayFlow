package com.diid.stayflow.notification.adapter.inbound.web

import com.diid.stayflow.notification.adapter.inbound.web.mapper.NotificationWebMapper
import com.diid.stayflow.notification.application.port.outbound.NotificationIdentity
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.http.HttpHeaders
import org.springframework.http.ResponseEntity
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter

class NotificationStreamControllerTest {
    private val identity =
        object : NotificationIdentity {
            override fun current() = error("A stream authenticates its own token")

            override fun viaAdminNetwork() = false

            override fun authenticate(
                token: String,
                viaAdminNetwork: Boolean,
            ) = error("The use case is stubbed")
        }

    // The Console reaches these streams through its Next rewrite, which gzips and holds events without no-transform.
    private fun assertUnbuffered(response: ResponseEntity<SseEmitter>) {
        assertEquals("no-store, no-transform", response.headers.getFirst(HttpHeaders.CACHE_CONTROL))
        assertEquals("no", response.headers.getFirst("X-Accel-Buffering"))
    }

    @Test fun `hotel stream tells proxies not to compress or buffer events`() {
        var token: String? = null
        val controller = NotificationStreamController { command, _ -> token = command.token }
        assertUnbuffered(controller.stream("hotel", "Bearer token"))
        assertEquals("token", token)
    }

    @Test fun `admin stream tells proxies not to compress or buffer events`() {
        var token: String? = null
        val controller =
            AdminNotificationController(
                identity,
                { error("unused") },
                { error("unused") },
                { error("unused") },
                { error("unused") },
                { command, _ -> token = command.token },
                NotificationWebMapper(),
            )
        assertUnbuffered(controller.stream("Bearer token"))
        assertEquals("token", token)
    }
}
