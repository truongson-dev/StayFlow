package com.diid.stayflow.notification.adapter.inbound.web

import com.diid.stayflow.notification.adapter.inbound.web.mapper.NotificationWebMapper
import com.diid.stayflow.notification.application.command.MarkAgencyNotificationReadCommand
import com.diid.stayflow.notification.application.command.MarkAllAgencyNotificationsReadCommand
import com.diid.stayflow.notification.application.command.SubscribeAgencyNotificationStreamCommand
import com.diid.stayflow.notification.application.port.inbound.CountUnreadAgencyNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.ListAgencyNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.MarkAgencyNotificationReadUseCase
import com.diid.stayflow.notification.application.port.inbound.MarkAllAgencyNotificationsReadUseCase
import com.diid.stayflow.notification.application.port.inbound.SubscribeAgencyNotificationStreamUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationIdentity
import com.diid.stayflow.notification.application.query.ListAgencyNotificationsQuery
import com.diid.stayflow.notification.application.query.UnreadAgencyNotificationCountQuery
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

/** The platform-wide Agency console inbox; it has no accommodation and no push devices. */
@RestController
@RequestMapping("/api/notification/agency")
class AgencyNotificationController(
    private val identity: NotificationIdentity,
    private val list: ListAgencyNotificationsUseCase,
    private val count: CountUnreadAgencyNotificationsUseCase,
    private val read: MarkAgencyNotificationReadUseCase,
    private val readAll: MarkAllAgencyNotificationsReadUseCase,
    private val subscribe: SubscribeAgencyNotificationStreamUseCase,
    private val mapper: NotificationWebMapper,
) {
    @GetMapping("/notifications")
    fun list(
        @RequestParam(defaultValue = "false") unreadOnly: Boolean,
        @RequestParam(required = false) cursor: String?,
        @RequestParam(defaultValue = "30") limit: Int,
    ) = mapper.agencyPage(list.execute(ListAgencyNotificationsQuery(identity.current(), unreadOnly, cursor, limit)))

    @GetMapping("/notifications/unread-count")
    fun count() = mapper.count(count.execute(UnreadAgencyNotificationCountQuery(identity.current())))

    @PostMapping("/notifications/{notificationId}/read")
    fun read(
        @PathVariable notificationId: String,
    ) = read.execute(MarkAgencyNotificationReadCommand(identity.current(), notificationId))

    @PostMapping("/notifications/read-all")
    fun readAll() = mapper.marked(readAll.execute(MarkAllAgencyNotificationsReadCommand(identity.current())))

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
        subscribe.execute(SubscribeAgencyNotificationStreamCommand(token), sink)
        return sink.stream()
    }
}
