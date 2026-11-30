package com.diid.stayflow.notification.adapter.inbound.web

import com.diid.stayflow.notification.adapter.inbound.web.mapper.NotificationWebMapper
import com.diid.stayflow.notification.application.command.MarkAdminNotificationReadCommand
import com.diid.stayflow.notification.application.command.MarkAllAdminNotificationsReadCommand
import com.diid.stayflow.notification.application.command.SubscribeAdminNotificationStreamCommand
import com.diid.stayflow.notification.application.port.inbound.CountUnreadAdminNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.ListAdminNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.MarkAdminNotificationReadUseCase
import com.diid.stayflow.notification.application.port.inbound.MarkAllAdminNotificationsReadUseCase
import com.diid.stayflow.notification.application.port.inbound.SubscribeAdminNotificationStreamUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationIdentity
import com.diid.stayflow.notification.application.query.ListAdminNotificationsQuery
import com.diid.stayflow.notification.application.query.UnreadAdminNotificationCountQuery
import com.diid.stayflow.notification.application.result.NotificationOperationException
import com.diid.stayflow.notification.application.result.NotificationOperationFailureKind
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter

/** The platform-wide Admin console inbox; it has no accommodation and no push devices. */
@RestController
@RequestMapping("/api/notification/admin")
class AdminNotificationController(
    private val identity: NotificationIdentity,
    private val list: ListAdminNotificationsUseCase,
    private val count: CountUnreadAdminNotificationsUseCase,
    private val read: MarkAdminNotificationReadUseCase,
    private val readAll: MarkAllAdminNotificationsReadUseCase,
    private val subscribe: SubscribeAdminNotificationStreamUseCase,
    private val mapper: NotificationWebMapper,
) {
    @GetMapping("/notifications")
    fun list(
        @RequestParam(defaultValue = "false") unreadOnly: Boolean,
        @RequestParam(required = false) cursor: String?,
        @RequestParam(defaultValue = "30") limit: Int,
    ) = mapper.adminPage(list.execute(ListAdminNotificationsQuery(identity.current(), unreadOnly, cursor, limit)))

    @GetMapping("/notifications/unread-count")
    fun count() = mapper.count(count.execute(UnreadAdminNotificationCountQuery(identity.current())))

    @PostMapping("/notifications/{notificationId}/read")
    fun read(
        @PathVariable notificationId: String,
    ) = read.execute(MarkAdminNotificationReadCommand(identity.current(), notificationId))

    @PostMapping("/notifications/read-all")
    fun readAll() = mapper.marked(readAll.execute(MarkAllAdminNotificationsReadCommand(identity.current())))

    @GetMapping("/stream", produces = [MediaType.TEXT_EVENT_STREAM_VALUE])
    fun stream(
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
        subscribe.execute(SubscribeAdminNotificationStreamCommand(token, identity.viaAdminNetwork()), sink)
        return sink.stream()
    }
}
