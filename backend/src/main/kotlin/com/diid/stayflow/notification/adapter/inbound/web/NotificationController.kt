package com.diid.stayflow.notification.adapter.inbound.web

import com.diid.stayflow.notification.adapter.inbound.web.mapper.NotificationWebMapper
import com.diid.stayflow.notification.application.command.MarkAllNotificationsReadCommand
import com.diid.stayflow.notification.application.command.MarkChannelNotificationsReadCommand
import com.diid.stayflow.notification.application.command.MarkNotificationReadCommand
import com.diid.stayflow.notification.application.port.inbound.CountUnreadNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.ListNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.MarkAllNotificationsReadUseCase
import com.diid.stayflow.notification.application.port.inbound.MarkChannelNotificationsReadUseCase
import com.diid.stayflow.notification.application.port.inbound.MarkNotificationReadUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationIdentity
import com.diid.stayflow.notification.application.query.ListNotificationsQuery
import com.diid.stayflow.notification.application.query.UnreadNotificationCountQuery
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/notification/accommodations/{accommodationId}/notifications")
class NotificationController(
    private val identity: NotificationIdentity,
    private val list: ListNotificationsUseCase,
    private val count: CountUnreadNotificationsUseCase,
    private val read: MarkNotificationReadUseCase,
    private val readAll: MarkAllNotificationsReadUseCase,
    private val readChannel: MarkChannelNotificationsReadUseCase,
    private val mapper: NotificationWebMapper,
) {
    @GetMapping fun list(
        @PathVariable accommodationId: String,
        @RequestParam(defaultValue = "false") unreadOnly: Boolean,
        @RequestParam(required = false) cursor: String?,
        @RequestParam(defaultValue = "30") limit: Int,
        @RequestParam(required = false) excludeKinds: Set<String>?,
    ) = mapper.page(
        list.execute(ListNotificationsQuery(identity.current(), accommodationId, unreadOnly, cursor, limit, excludeKinds.orEmpty())),
    )

    /** `excludeKinds` (comma-separated) leaves kinds another app owns out of the count, as of the listing. */
    @GetMapping("/unread-count")
    fun count(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) excludeKinds: Set<String>?,
    ) = mapper.count(count.execute(UnreadNotificationCountQuery(identity.current(), accommodationId, excludeKinds.orEmpty())))

    @PostMapping("/{notificationId}/read")
    fun read(
        @PathVariable accommodationId: String,
        @PathVariable notificationId: String,
    ) = read.execute(MarkNotificationReadCommand(identity.current(), accommodationId, notificationId))

    /** No request body; `excludeKinds` keeps those kinds unread. */
    @PostMapping("/read-all")
    fun readAll(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) excludeKinds: Set<String>?,
    ) = mapper.marked(readAll.execute(MarkAllNotificationsReadCommand(identity.current(), accommodationId, excludeKinds.orEmpty())))

    /** No request body: Mobile's fetch sends a stray byte as an empty POST body. */
    @PostMapping("/channels/{channelId}/read")
    fun readChannel(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
    ) = mapper.marked(readChannel.execute(MarkChannelNotificationsReadCommand(identity.current(), accommodationId, channelId)))
}
