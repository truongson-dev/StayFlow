package com.diid.stayflow.notification

import com.diid.stayflow.notification.application.command.CancelTaskNotificationsCommand
import com.diid.stayflow.notification.application.command.MarkAllNotificationsReadCommand
import com.diid.stayflow.notification.application.command.MarkChannelNotificationsReadCommand
import com.diid.stayflow.notification.application.command.MarkNotificationReadCommand
import com.diid.stayflow.notification.application.command.NotificationActorInput
import com.diid.stayflow.notification.application.port.outbound.NotificationAccessContext
import com.diid.stayflow.notification.application.port.outbound.NotificationAccessFacts
import com.diid.stayflow.notification.application.port.outbound.NotificationOwnerAccessContext
import com.diid.stayflow.notification.application.port.outbound.NotificationOwnerAccessFacts
import com.diid.stayflow.notification.application.port.outbound.NotificationSubscription
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.application.query.ListNotificationsQuery
import com.diid.stayflow.notification.application.query.UnreadNotificationCountQuery
import com.diid.stayflow.notification.application.result.NotificationOperationException
import com.diid.stayflow.notification.application.result.NotificationOperationFailureKind
import com.diid.stayflow.notification.application.service.CancelTaskNotificationsService
import com.diid.stayflow.notification.application.service.CountUnreadNotificationsService
import com.diid.stayflow.notification.application.service.ListNotificationsService
import com.diid.stayflow.notification.application.service.MarkAllNotificationsReadService
import com.diid.stayflow.notification.application.service.MarkChannelNotificationsReadService
import com.diid.stayflow.notification.application.service.MarkNotificationReadService
import com.diid.stayflow.notification.application.service.NotificationAccess
import com.diid.stayflow.notification.application.service.NotificationBoundary
import com.diid.stayflow.notification.domain.exception.NotificationFailure
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.model.NotificationPushStatus
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import com.diid.stayflow.notification.domain.port.outbound.NotificationInboxRepositories
import com.diid.stayflow.notification.domain.port.outbound.NotificationInboxRepository
import com.diid.stayflow.notification.domain.port.outbound.NotificationPosition
import com.diid.stayflow.notification.domain.port.outbound.PushRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.fail
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class NotificationInboxTest {
    private val now = Instant.parse("2026-09-11T10:00:00Z")
    private val actor = NotificationActorInput("STAFF", "staff", "hotel")
    private var facts = NotificationAccessFacts(true, true, false, now.minusSeconds(60), now.plusSeconds(60), null)
    private val rows = mutableListOf<Notification>()
    private val changes = mutableListOf<Pair<String?, NotificationRecipient>>()
    private var queried = false
    private val repository: NotificationInboxRepository =
        object : NotificationInboxRepository {
            override fun page(
                staffId: String,
                accommodationId: String,
                unreadOnly: Boolean,
                before: NotificationPosition?,
                limit: Int,
                excludeKinds: Set<String>,
            ): List<Notification> {
                queried = true
                return scoped(staffId, accommodationId)
                    .filter {
                        it.kind !in excludeKinds &&
                            (!unreadOnly || it.readAt == null) &&
                            (before == null || it.createdAt < before.createdAt || (it.createdAt == before.createdAt && it.id < before.id))
                    }.sortedWith(compareByDescending<Notification> { it.createdAt }.thenByDescending { it.id })
                    .take(limit)
            }

            private fun scoped(
                staffId: String,
                accommodationId: String,
            ) = rows.filter {
                it.recipientId == staffId &&
                    it.accommodationId == accommodationId
            }

            override fun unreadCount(
                staffId: String,
                accommodationId: String,
                excludeKinds: Set<String>,
            ): Long {
                queried = true
                return scoped(staffId, accommodationId).count { it.readAt == null && it.kind !in excludeKinds }.toLong()
            }

            override fun markRead(
                staffId: String,
                accommodationId: String,
                id: String,
                at: Instant,
            ): Boolean {
                val index = rows.indexOfFirst { it.id == id && it.recipientId == staffId && it.accommodationId == accommodationId }
                if (index < 0) return false
                val row = rows[index]
                rows[index] =
                    Notification.rehydrate(
                        row.id,
                        row.accommodationId,
                        row.requestId,
                        row.recipientId,
                        row.eventId,
                        row.kind,
                        row.title,
                        row.body,
                        row.pushStatus,
                        row.expiresAt,
                        row.nextAttemptAt,
                        row.createdAt,
                        row.readAt ?: at,
                        row.channelId,
                        row.messageId,
                    )
                return true
            }

            override fun markAllRead(
                staffId: String,
                accommodationId: String,
                at: Instant,
                excludeKinds: Set<String>,
            ): Int {
                queried = true
                val unread = scoped(staffId, accommodationId).filter { it.readAt == null && it.kind !in excludeKinds }
                unread.forEach { markRead(staffId, accommodationId, it.id, at) }
                return unread.size
            }

            override fun markChannelRead(
                staffId: String,
                accommodationId: String,
                channelId: String,
                at: Instant,
            ): Int {
                val unread =
                    scoped(staffId, accommodationId).filter {
                        it.kind == "CHANNEL_MESSAGE" && it.channelId == channelId && it.readAt == null
                    }
                unread.forEach { markRead(staffId, accommodationId, it.id, at) }
                return unread.size
            }

            override fun withdraw(
                accommodationId: String,
                kind: String,
                param: String,
                value: String,
                at: Instant,
            ): List<String> = error("Not used")

            override fun relocateTask(
                accommodationId: String,
                requestId: String,
                roomCode: String?,
            ): Set<String> = error("Not used")

            override fun resolveTask(
                accommodationId: String,
                requestId: String,
                kinds: Set<String>,
                at: Instant,
            ): Set<String> {
                val open =
                    rows.filter {
                        it.accommodationId == accommodationId && it.requestId == requestId && it.kind in kinds && it.readAt == null
                    }
                open.forEach { markRead(it.recipientId, accommodationId, it.id, at) }
                return open.map { it.recipientId }.toSet()
            }
        }
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private var locked = false
    private val subscription =
        NotificationSubscription {
            if (locked) throw NotificationFailure("SUBSCRIPTION_EXPIRED", NotificationFailureKind.FORBIDDEN, "An assigned plan is required")
        }
    private val access = NotificationAccess(NotificationAccessContext { _, _ -> facts }, clock, subscription)
    private val work =
        object : NotificationUnitOfWork {
            override fun <T> execute(block: () -> T) = block()

            override fun afterRollback(action: () -> Unit) = Unit
        }
    private val updates = NotificationUpdates { hotel, staff -> changes.add(hotel to staff) }
    private val list = ListNotificationsService(NotificationInboxRepositories { repository }, access, work, NotificationBoundary())
    private val count = CountUnreadNotificationsService(NotificationInboxRepositories { repository }, access, work, NotificationBoundary())
    private val read =
        MarkNotificationReadService(NotificationInboxRepositories { repository }, access, work, updates, NotificationBoundary(), clock)
    private val readAll =
        MarkAllNotificationsReadService(NotificationInboxRepositories { repository }, access, work, updates, NotificationBoundary(), clock)
    private val readChannel =
        MarkChannelNotificationsReadService(
            NotificationInboxRepositories { repository },
            access,
            work,
            updates,
            NotificationBoundary(),
            clock,
        )

    private fun notification(
        id: String,
        staff: String = "staff",
        status: NotificationPushStatus = NotificationPushStatus.PENDING,
        kind: String = "TASK_AVAILABLE",
        task: String? = "task",
        channel: String? = null,
    ) = Notification.rehydrate(
        id,
        "hotel",
        task,
        staff,
        "event-$id",
        kind,
        "Task",
        "Preview",
        status,
        now.plusSeconds(300),
        now,
        now,
        channelId = channel,
        messageId = channel?.let { "message-$id" },
    )

    @Test fun `foreign owner wrong scope and expired shift cannot query inbox`() {
        // An Owner is judged by ownership, which this fixture never grants.
        for (invalid in listOf(actor.copy(kind = "OWNER"), actor.copy(accommodationId = "other"))) {
            assertEquals(
                NotificationOperationFailureKind.NOT_FOUND,
                assertThrows(NotificationOperationException::class.java) {
                    list.execute(ListNotificationsQuery(invalid, "hotel"))
                }.kind,
            )
        }
        facts = facts.copy(shiftExpectedEndAt = now)
        assertThrows(NotificationOperationException::class.java) { list.execute(ListNotificationsQuery(actor, "hotel")) }
        assertFalse(queried)
    }

    @Test fun `a Staff of a hotel without a usable plan cannot reach the inbox but may still unregister a device`() {
        locked = true
        for (call in listOf({
            list.execute(ListNotificationsQuery(actor, "hotel"))
        }, { count.execute(UnreadNotificationCountQuery(actor, "hotel")) })) {
            val failure = assertThrows(NotificationOperationException::class.java) { call() }
            assertEquals("SUBSCRIPTION_EXPIRED", failure.code)
            assertEquals(NotificationOperationFailureKind.FORBIDDEN, failure.kind)
        }
        assertFalse(queried)
        assertEquals(NotificationRecipient.staff("staff"), access.requireWithoutPlan(actor, "hotel"))
        assertThrows(NotificationFailure::class.java) { access.require(actor, "hotel") }
    }

    @Test fun `an Owner keeps the inbox while the plan is unusable because the expiry reminder lives there`() {
        locked = true
        val owner = NotificationActorInput("OWNER", "owner", null)
        val ownerAccess =
            NotificationAccess(
                NotificationAccessContext { _, _ -> facts },
                clock,
                subscription,
                owners = NotificationOwnerAccessContext { _, _ -> NotificationOwnerAccessFacts(true, true, true) },
            )
        assertEquals(NotificationRecipient(NotificationAudience.OWNER, "owner"), ownerAccess.require(owner, "hotel"))
    }

    @Test fun `pagination cursor retains tied timestamp position and excludes other recipients`() {
        rows.addAll(listOf(notification("c"), notification("b"), notification("a"), notification("z", "other")))
        val first = list.execute(ListNotificationsQuery(actor, "hotel", limit = 2))
        assertEquals(listOf("c", "b"), first.items.map { it.id })
        assertNotNull(first.nextCursor)
        val last = list.execute(ListNotificationsQuery(actor, "hotel", cursor = first.nextCursor, limit = 2))
        assertEquals(listOf("a"), last.items.map { it.id })
        assertNull(last.nextCursor)
    }

    @Test fun `malformed cursor and out of bounds limits fail before repository access`() {
        for (query in listOf(
            ListNotificationsQuery(actor, "hotel", cursor = "!invalid!"),
            ListNotificationsQuery(actor, "hotel", cursor = "x".repeat(1025)),
            ListNotificationsQuery(actor, "hotel", limit = 0),
            ListNotificationsQuery(actor, "hotel", limit = 101),
        )) {
            assertEquals(
                NotificationOperationFailureKind.INVALID_INPUT,
                assertThrows(NotificationOperationException::class.java) {
                    list.execute(query)
                }.kind,
            )
        }
        assertFalse(queried)
    }

    @Test fun `a client leaves excluded kinds out of its listing, unread count and read-all`() {
        rows.addAll(listOf(notification("task"), notification("qr", kind = "GUEST_QR_READY", task = null)))
        val desk = setOf("GUEST_QR_READY")

        assertEquals(listOf("task"), list.execute(ListNotificationsQuery(actor, "hotel", excludeKinds = desk)).items.map { it.id })
        assertEquals(1L, count.execute(UnreadNotificationCountQuery(actor, "hotel", desk)).count)
        assertEquals(1, readAll.execute(MarkAllNotificationsReadCommand(actor, "hotel", desk)).updated)
        assertEquals(listOf(now, null), rows.map { it.readAt })
        assertEquals(1L, count.execute(UnreadNotificationCountQuery(actor, "hotel")).count)
        val every = list.execute(ListNotificationsQuery(actor, "hotel")).items
        assertEquals(setOf("qr", "task"), every.map { it.id }.toSet())
    }

    @Test fun `an unknown excluded kind fails before repository access`() {
        val unknown = setOf("GUEST_QR_READY", "NOT_A_KIND")
        for (call in listOf<() -> Unit>(
            { list.execute(ListNotificationsQuery(actor, "hotel", excludeKinds = unknown)) },
            { count.execute(UnreadNotificationCountQuery(actor, "hotel", unknown)) },
            { readAll.execute(MarkAllNotificationsReadCommand(actor, "hotel", unknown)) },
        )) {
            assertEquals(
                NotificationOperationFailureKind.INVALID_INPUT,
                assertThrows(NotificationOperationException::class.java) { call() }.kind,
            )
        }
        assertFalse(queried)
    }

    @Test fun `read operations preserve push status and do not touch another recipient`() {
        rows.addAll(
            listOf(
                notification("pending"),
                notification("cancelled", status = NotificationPushStatus.CANCELLED),
                notification("other", "other"),
            ),
        )
        read.execute(MarkNotificationReadCommand(actor, "hotel", "pending"))
        read.execute(MarkNotificationReadCommand(actor, "hotel", "pending"))
        assertEquals(1, readAll.execute(MarkAllNotificationsReadCommand(actor, "hotel")).updated)
        assertEquals(0, readAll.execute(MarkAllNotificationsReadCommand(actor, "hotel")).updated)
        assertEquals(0L, count.execute(UnreadNotificationCountQuery(actor, "hotel")).count)
        assertEquals(
            listOf(NotificationPushStatus.PENDING, NotificationPushStatus.CANCELLED, NotificationPushStatus.PENDING),
            rows.map {
                it.pushStatus
            },
        )
        assertEquals(listOf(now, now, null), rows.map { it.readAt })
        assertTrue(changes.all { it == "hotel" to NotificationRecipient.staff("staff") })
        assertEquals(
            NotificationOperationFailureKind.NOT_FOUND,
            assertThrows(NotificationOperationException::class.java) {
                read.execute(MarkNotificationReadCommand(actor, "hotel", "other"))
            }.kind,
        )
    }

    @Test fun `a task that moves on resolves its offers for the whole pool and keeps other notices unread`() {
        rows.addAll(
            listOf(
                notification("offer"),
                notification("offer-other", "other"),
                notification("reminder", kind = "TASK_REMINDER"),
                notification("assigned", kind = "TASK_ASSIGNED"),
                notification("another-task", task = "another"),
            ),
        )
        val push = mock(PushRepository::class.java)
        val cancel = CancelTaskNotificationsService(push, repository, work, updates, clock, NotificationBoundary())

        cancel.execute(CancelTaskNotificationsCommand("hotel", "task"))

        verify(push).cancel("hotel", "task", emptySet(), now)
        assertEquals(listOf(now, now, now, null, null), rows.map { it.readAt })
        // Only the hand-over notice and the other task stay unread.
        assertEquals(2L, count.execute(UnreadNotificationCountQuery(actor, "hotel")).count)
        assertEquals(
            setOf("hotel" to NotificationRecipient.staff("staff"), "hotel" to NotificationRecipient.staff("other")),
            changes.toSet(),
        )
        // Resolving again finds nothing and tells no inbox.
        changes.clear()
        cancel.execute(CancelTaskNotificationsCommand("hotel", "task"))
        assertTrue(changes.isEmpty())
    }

    @Test fun `a newer offer supersedes only the kinds it names`() {
        rows.addAll(listOf(notification("offer"), notification("escalated", kind = "TASK_ESCALATED")))
        val cancel =
            CancelTaskNotificationsService(mock(PushRepository::class.java), repository, work, updates, clock, NotificationBoundary())

        cancel.execute(CancelTaskNotificationsCommand("hotel", "task", setOf("TASK_AVAILABLE", "TASK_REMINDER", "TASK_ASSIGNED")))

        assertEquals(listOf(now, null), rows.map { it.readAt })
    }

    @Test fun `opening a channel reads only that reader's notices of that channel`() {
        rows.addAll(
            listOf(
                notification("lobby-1", kind = "CHANNEL_MESSAGE", task = null, channel = "lobby"),
                notification("lobby-2", kind = "CHANNEL_MESSAGE", task = null, channel = "lobby"),
                notification("lobby-other", "other", kind = "CHANNEL_MESSAGE", task = null, channel = "lobby"),
                notification("rooms", kind = "CHANNEL_MESSAGE", task = null, channel = "rooms"),
                notification("offer"),
            ),
        )

        assertEquals(2, readChannel.execute(MarkChannelNotificationsReadCommand(actor, "hotel", "lobby")).updated)

        assertEquals(listOf(now, now, null, null, null), rows.map { it.readAt })
        assertEquals(listOf("hotel" to NotificationRecipient.staff("staff")), changes)
        // Reading it again, or a channel without notices, changes nothing and tells no inbox.
        changes.clear()
        assertEquals(0, readChannel.execute(MarkChannelNotificationsReadCommand(actor, "hotel", "lobby")).updated)
        assertEquals(0, readChannel.execute(MarkChannelNotificationsReadCommand(actor, "hotel", "unknown")).updated)
        assertTrue(changes.isEmpty())
        facts = facts.copy(shiftExpectedEndAt = now)
        assertThrows(NotificationOperationException::class.java) {
            readChannel.execute(MarkChannelNotificationsReadCommand(actor, "hotel", "rooms"))
        }
        assertNull(rows.single { it.id == "rooms" }.readAt)
    }

    @Test fun `a finished task resolves its hand-over and return notices too`() {
        rows.addAll(
            listOf(
                notification("offer"),
                notification("assigned", kind = "TASK_ASSIGNED"),
                notification("released", "other", kind = "TASK_RELEASED"),
                notification("message", kind = "CHANNEL_MESSAGE", task = null, channel = "lobby"),
                notification("another-assigned", kind = "TASK_ASSIGNED", task = "another"),
            ),
        )
        val cancel =
            CancelTaskNotificationsService(mock(PushRepository::class.java), repository, work, updates, clock, NotificationBoundary())

        cancel.execute(CancelTaskNotificationsCommand("hotel", "task", finished = true))

        assertEquals(listOf(now, now, now, null, null), rows.map { it.readAt })
    }
}
