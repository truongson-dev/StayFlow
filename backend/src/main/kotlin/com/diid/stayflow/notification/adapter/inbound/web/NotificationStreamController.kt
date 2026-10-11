package com.diid.stayflow.notification.adapter.inbound.web

import com.diid.stayflow.notification.application.command.SubscribeNotificationStreamCommand
import com.diid.stayflow.notification.application.port.inbound.SubscribeNotificationStreamUseCase
import com.diid.stayflow.notification.application.result.NotificationOperationException
import com.diid.stayflow.notification.application.result.NotificationOperationFailureKind
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter

@RestController
@RequestMapping("/api/notification/accommodations/{accommodationId}/stream")
class NotificationStreamController(
    private val subscribe: SubscribeNotificationStreamUseCase,
) {
    @GetMapping(produces = [MediaType.TEXT_EVENT_STREAM_VALUE])
    fun stream(
        @PathVariable accommodationId: String,
        @RequestHeader("Authorization") authorization: String,
    ): ResponseEntity<SseEmitter> {
        val token =
            authorization.takeIf { it.startsWith("Bearer ") }?.substring(7)
                ?: throw NotificationOperationException(
                    "NOTIFICATION_UNAUTHENTICATED",
                    NotificationOperationFailureKind.UNAUTHENTICATED,
                    "Bearer authentication is required",
                )
        val sink = NotificationSseSink()
        subscribe.execute(SubscribeNotificationStreamCommand(accommodationId, token), sink)
        return sink.stream()
    }
}
