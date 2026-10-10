package com.diid.stayflow.communication.application

import com.diid.stayflow.communication.application.command.ChannelCommand
import com.diid.stayflow.communication.application.command.CommunicationActorInput
import com.diid.stayflow.communication.application.command.EditMessageCommand
import com.diid.stayflow.communication.application.command.MessageUpload
import com.diid.stayflow.communication.application.command.SendMessageCommand
import com.diid.stayflow.communication.application.port.outbound.ChannelMessageMetric
import com.diid.stayflow.communication.application.port.outbound.ChannelMessageMetrics
import com.diid.stayflow.communication.application.port.outbound.ChannelMessageNotifications
import com.diid.stayflow.communication.application.port.outbound.ChatMessageCounter
import com.diid.stayflow.communication.application.port.outbound.CheckoutChannelContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationAuthorization
import com.diid.stayflow.communication.application.port.outbound.CommunicationCheckoutContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationGuestMessageAlerts
import com.diid.stayflow.communication.application.port.outbound.CommunicationProfile
import com.diid.stayflow.communication.application.port.outbound.CommunicationProfiles
import com.diid.stayflow.communication.application.port.outbound.CommunicationTaskContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationTenantAdministration
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.CommunicationUpdates
import com.diid.stayflow.communication.application.port.outbound.MessageMediaStorage
import com.diid.stayflow.communication.application.port.outbound.StoredMessageMedia
import com.diid.stayflow.communication.application.port.outbound.TaskChannelContext
import com.diid.stayflow.communication.application.result.CommunicationOperationException
import com.diid.stayflow.communication.application.result.CommunicationOperationFailureKind
import com.diid.stayflow.communication.application.service.ChannelAccessService
import com.diid.stayflow.communication.application.service.ChannelMessageBroadcast
import com.diid.stayflow.communication.application.service.CommunicationBoundary
import com.diid.stayflow.communication.application.service.EditMessageService
import com.diid.stayflow.communication.application.service.JoinChannelService
import com.diid.stayflow.communication.application.service.LeaveChannelService
import com.diid.stayflow.communication.application.service.ListChannelsService
import com.diid.stayflow.communication.application.service.ListMessagesService
import com.diid.stayflow.communication.application.service.ReadChannelMembershipService
import com.diid.stayflow.communication.application.service.ReadChannelMessageNotificationPolicyService
import com.diid.stayflow.communication.application.service.ReadChannelService
import com.diid.stayflow.communication.application.service.ScopedChannelReader
import com.diid.stayflow.communication.application.service.SendMessageService
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.model.CommunicationActorKind
import com.diid.stayflow.communication.domain.model.Message
import com.diid.stayflow.communication.domain.port.outbound.ChannelMembershipRepository
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import com.diid.stayflow.communication.domain.port.outbound.MessageRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.fail
import org.junit.jupiter.api.Test
import java.io.ByteArrayInputStream
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class CommunicationMessageWorkflowTest {
    private val now = Instant.parse("2026-09-06T12:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val actor = CommunicationActorInput("STAFF", "staff", "hotel")
    private val repository = MemoryMessages()
    private val channels = MemoryChannels(Channel.createInternal("channel", "hotel", "Internal", null, 0, "staff", now))
    private val revokedReaders = mutableSetOf("revoked")
    private val authorization =
        object : CommunicationAuthorization {
            override fun validate(
                actor: CommunicationActor,
                accommodationId: String,
            ) {
                communicationRequire(actor.accommodationId == accommodationId, CommunicationFailureKind.FORBIDDEN, "Wrong scope")
            }

            override fun requireCapability(
                actor: CommunicationActor,
                accommodationId: String,
                capability: String,
                lock: Boolean,
            ) {
                communicationRequire(actor.id !in revokedReaders, CommunicationFailureKind.FORBIDDEN, "Permission revoked")
            }
        }
    private val access = ChannelAccessService(authorization, CommunicationTaskContext { _, _ -> null })
    private val scoped = ScopedChannelReader(channels)
    private val work = MemoryWork()
    private val storage = MemoryStorage()
    private var publications = 0
    private val updates = CommunicationUpdates { _, _ -> publications++ }
    private val boundary = CommunicationBoundary()
    private val members = linkedSetOf("staff", "recipient", "revoked")
    private val memberships =
        object : ChannelMembershipRepository {
            override fun joined(
                accommodationId: String,
                channelId: String,
                staffId: String,
            ) = staffId in members

            override fun members(
                accommodationId: String,
                channelId: String,
            ) = members.toSet()

            override fun join(
                accommodationId: String,
                channelId: String,
                staffId: String,
                now: Instant,
            ) {
                members += staffId
            }

            override fun leave(
                accommodationId: String,
                channelId: String,
                staffId: String,
                now: Instant,
            ) {
                members -= staffId
            }
        }
    private val notified = mutableListOf<Pair<String, Set<String>>>()
    private val previews = mutableListOf<Pair<String, String>>()
    private val notificationParams = mutableListOf<Map<String, Any>>()
    private var failNotification = false
    private val notificationPort =
        ChannelMessageNotifications { _, _, id, sender, preview, recipients, params ->
            check(!failNotification) { "notification write failure" }
            notified += id to recipients
            previews += sender to preview
            notificationParams += params
        }
    private val alerted = mutableListOf<List<String>>()
    private val alerts =
        CommunicationGuestMessageAlerts { hotel, taskId, messageId, preview -> alerted += listOf(hotel, taskId, messageId, preview) }
    private val broadcast =
        ChannelMessageBroadcast(
            memberships,
            access,
            notificationPort,
            CommunicationProfiles {
                _,
                _,
                ->
                CommunicationProfile("Sender", true)
            },
            alerts,
        )
    private val profileReads = mutableListOf<Pair<String, String>>()
    private val profileRows = mutableMapOf("staff" to CommunicationProfile("Lan", true))
    private val profiles =
        CommunicationProfiles { hotel, staff ->
            profileReads += hotel to staff
            profileRows[staff]
        }
    private val list = ListMessagesService(repository, scoped, access, work, boundary, profiles)
    private val counted = mutableListOf<Boolean>()
    private val send =
        SendMessageService(
            repository,
            scoped,
            access,
            storage,
            work,
            updates,
            boundary,
            clock,
            broadcast,
            profiles,
            ChatMessageCounter { counted += it },
        )
    private val edit = EditMessageService(repository, scoped, access, authorization, work, updates, boundary, clock, profiles)

    private fun command(
        body: String = "hello",
        sender: CommunicationActorInput = actor,
    ) = SendMessageCommand(sender, "hotel", "channel", "client-1", body)

    @Test fun `idempotent send survives later text edit and conflicting retry is rejected`() {
        val first = send.execute(command())
        val changed = edit.execute(EditMessageCommand(actor, "hotel", "channel", first.id, "changed"))
        assertEquals(changed, send.execute(command()))
        assertEquals(1, repository.rows.size)
        assertEquals(2, publications)
        assertThrows(CommunicationOperationException::class.java) { send.execute(command("different")) }
        assertThrows(CommunicationOperationException::class.java) { send.execute(command(sender = actor.copy(id = "another"))) }
    }

    @Test fun `a stored message is counted once, by side, and an idempotent retry or a refused send is not counted`() {
        send.execute(command())
        send.execute(command())
        assertEquals(listOf(false), counted)
        assertThrows(CommunicationOperationException::class.java) { send.execute(command("different")) }
        assertThrows(CommunicationOperationException::class.java) { send.execute(command(sender = actor.copy(accommodationId = "other"))) }
        assertEquals(listOf(false), counted)
    }

    @Test fun `foreign scope fails before any channel lock`() {
        assertThrows(CommunicationOperationException::class.java) { send.execute(command(sender = actor.copy(accommodationId = "other"))) }
        assertEquals(0, channels.locks)
    }

    @Test fun `invalid empty message and non-owner edit never persist`() {
        assertThrows(CommunicationOperationException::class.java) { send.execute(command("  ")) }
        assertTrue(repository.rows.isEmpty())
        val message = send.execute(command())
        assertThrows(CommunicationOperationException::class.java) {
            edit.execute(EditMessageCommand(actor.copy(id = "other"), "hotel", "channel", message.id, "bad"))
        }
        assertEquals("hello", repository.rows[message.id]?.body)
    }

    @Test fun `media is cleaned when surrounding transaction rolls back after send returns`() {
        send.execute(command().copy(attachments = listOf(MessageUpload(byteArrayOf(1, 2), "image/png", "photo.png"))))
        assertEquals(1, storage.objects.size)
        work.rollback()
        assertTrue(storage.objects.isEmpty())
    }

    @Test fun `failure after storing media removes blob and retains original error`() {
        repository.fail = true
        assertThrows(IllegalStateException::class.java) {
            send.execute(command().copy(attachments = listOf(MessageUpload(byteArrayOf(1), "image/png", "p.png"))))
        }
        assertTrue(storage.objects.isEmpty())
    }

    @Test fun `channel pages scan past private task channels without exposing their IDs`() {
        val rows =
            listOf(
                Channel.createTask("a", "hotel", "hidden-a", "Task A", now),
                Channel.createTask("b", "hotel", "hidden-b", "Task B", now),
                Channel.createInternal("c", "hotel", "Internal C", null, 0, "staff", now),
                Channel.createInternal("d", "hotel", "Internal D", null, 0, "staff", now),
            )
        val paged =
            object : ChannelRepository {
                override fun find(
                    id: String,
                    lock: Boolean,
                ) = rows.find { it.id == id }

                override fun findScoped(
                    accommodationId: String,
                    id: String,
                    lock: Boolean,
                ) = find(id, lock)?.takeIf {
                    it.accommodationId ==
                        accommodationId
                }

                override fun findTask(taskId: String) = rows.find { it.taskId == taskId }

                override fun list(
                    accommodationId: String,
                    afterId: String?,
                    limit: Int,
                ) = rows
                    .filter {
                        it.accommodationId == accommodationId &&
                            (afterId == null || it.id > afterId)
                    }.take(limit)

                override fun save(channel: Channel) = error("read only fixture")
            }
        val counted = mutableListOf<Collection<String>>()
        val metrics =
            ChannelMessageMetrics { _, ids ->
                counted += ids
                mapOf("c" to ChannelMessageMetric(3, now))
            }
        val list = ListChannelsService(paged, access, authorization, work, boundary, metrics, repository, profiles)
        val first =
            list.execute(
                com.diid.stayflow.communication.application.query
                    .ListChannelsQuery(actor, "hotel", limit = 1),
            )
        assertEquals(listOf("c"), first.items.map { it.id })
        // R6-web-16: one grouped read per page; a channel without messages counts zero and has no last message.
        assertEquals(3L to now, first.items.single().let { it.messageCount to it.lastMessageAt })
        val second =
            list.execute(
                com.diid.stayflow.communication.application.query
                    .ListChannelsQuery(actor, "hotel", afterId = first.nextAfterId, limit = 1),
            )
        assertEquals(listOf("d"), second.items.map { it.id })
        assertEquals(0L to null, second.items.single().let { it.messageCount to it.lastMessageAt })
        assertEquals(listOf(listOf("c"), listOf("d")), counted)
    }

    @Test fun `archived channel returns committed retry but rejects new writes and changed payload`() {
        val first = send.execute(command())
        channels.channel = channels.channel.archive(now)
        assertEquals(first, send.execute(command()))
        assertThrows(CommunicationOperationException::class.java) { send.execute(command("changed")) }
        assertThrows(CommunicationOperationException::class.java) { send.execute(command().copy(clientMessageId = "new-key")) }
        assertEquals(1, repository.rows.size)
        assertEquals(1, publications)
    }

    @Test fun `channel scan is bounded and continuation traverses empty private pages`() {
        val rows =
            (1..9).map { Channel.createTask(it.toString().padStart(2, '0'), "hotel", "hidden-$it", "Task $it", now) } +
                Channel.createInternal("10", "hotel", "Internal", null, 0, "staff", now)
        var accesses = 0
        val paged =
            object : ChannelRepository {
                override fun find(
                    id: String,
                    lock: Boolean,
                ) = rows.find { it.id == id }

                override fun findScoped(
                    accommodationId: String,
                    id: String,
                    lock: Boolean,
                ) = find(id, lock)?.takeIf {
                    it.accommodationId ==
                        accommodationId
                }

                override fun findTask(taskId: String) = rows.find { it.taskId == taskId }

                override fun list(
                    accommodationId: String,
                    afterId: String?,
                    limit: Int,
                ) = rows.filter { afterId == null || it.id > afterId }.take(limit)

                override fun save(channel: Channel) = error("read only fixture")
            }
        val boundedAccess =
            ChannelAccessService(
                authorization,
                CommunicationTaskContext { _, _ ->
                    accesses++
                    null
                },
            )
        val counted = mutableListOf<Collection<String>>()
        val metrics =
            ChannelMessageMetrics { _, ids ->
                counted += ids
                emptyMap()
            }
        val list = ListChannelsService(paged, boundedAccess, authorization, work, boundary, metrics, repository, profiles)
        val query =
            com.diid.stayflow.communication.application.query
                .ListChannelsQuery(actor, "hotel", limit = 1)
        val first = list.execute(query)
        assertTrue(first.items.isEmpty())
        assertEquals("04", first.nextAfterId)
        assertEquals(4, accesses)
        val second = list.execute(query.copy(afterId = first.nextAfterId))
        assertTrue(second.items.isEmpty())
        assertEquals("08", second.nextAfterId)
        val third = list.execute(query.copy(afterId = second.nextAfterId))
        assertEquals(listOf("10"), third.items.map { it.id })
        assertNull(third.nextAfterId)
        // Hidden task channels are never counted.
        assertEquals(listOf(emptyList(), emptyList(), listOf("10")), counted)
    }

    @Test fun `upload policy rejects size type and attachment count before permissive storage is called`() {
        // B80: a file over the limit is 413 COMMUNICATION_MEDIA_TOO_LARGE; every other bad upload stays 400.
        val invalid =
            listOf(
                listOf(MessageUpload(ByteArray(25 * 1024 * 1024 + 1), "image/png", "large.png")) to
                    CommunicationOperationFailureKind.PAYLOAD_TOO_LARGE,
                listOf(MessageUpload(byteArrayOf(), "image/png", "empty.png")) to CommunicationOperationFailureKind.INVALID_INPUT,
                listOf(MessageUpload(byteArrayOf(1), "text/html", "page.html")) to CommunicationOperationFailureKind.INVALID_INPUT,
                List(11) { MessageUpload(byteArrayOf(1), "image/png", "photo.png") } to CommunicationOperationFailureKind.INVALID_INPUT,
            )
        for ((uploads, kind) in invalid) {
            val failure = assertThrows(CommunicationOperationException::class.java) { send.execute(command().copy(attachments = uploads)) }
            assertEquals(kind, failure.kind)
        }
        assertEquals(0, storage.calls)
        assertTrue(repository.rows.isEmpty())
        assertEquals(0, publications)
    }

    @Test fun `provider reported unsupported or mismatched actual media is removed before message persistence`() {
        for ((claim, actual) in listOf(null to "text/html", "image/png" to "video/mp4")) {
            storage.reportedType = actual
            val failure =
                assertThrows(CommunicationOperationException::class.java) {
                    send.execute(command().copy(attachments = listOf(MessageUpload(byteArrayOf(1), claim, "media"))))
                }
            assertEquals(CommunicationOperationFailureKind.INVALID_INPUT, failure.kind)
            assertTrue(storage.objects.isEmpty())
            assertTrue(repository.rows.isEmpty())
        }
        assertEquals(0, publications)
    }

    @Test fun `provider reported wrong size is cleaned before message persistence`() {
        storage.reportedSize = 2
        val failure =
            assertThrows(CommunicationOperationException::class.java) {
                send.execute(command().copy(attachments = listOf(MessageUpload(byteArrayOf(1), "image/png", "photo.png"))))
            }
        assertEquals(CommunicationOperationFailureKind.INVALID_INPUT, failure.kind)
        assertTrue(storage.objects.isEmpty())
        assertTrue(repository.rows.isEmpty())
        assertEquals(0, publications)
    }

    @Test fun `ten attachments persist and archived retry does not store media twice`() {
        val uploads = List(10) { MessageUpload(byteArrayOf(it.toByte()), "image/png", "photo-$it.png") }
        val request = command().copy(attachments = uploads)
        val first = send.execute(request)
        assertEquals(10, first.attachments.size)
        channels.channel = channels.channel.archive(now)
        assertEquals(first, send.execute(request))
        assertEquals(10, storage.calls)
        assertEquals(1, publications)
    }

    @Test fun `new message notifies only joined readers except sender and retry creates no second notification`() {
        val first = send.execute(command())
        assertEquals(listOf(first.id to setOf("recipient")), notified)
        assertEquals(first, send.execute(command()))
        assertEquals(1, notified.size)
        edit.execute(EditMessageCommand(actor, "hotel", "channel", first.id, "edited"))
        assertEquals(1, notified.size)
        members.remove("recipient")
        send.execute(command().copy(clientMessageId = "second"))
        assertEquals(1, notified.size)
    }

    @Test fun `notification persistence failure propagates before realtime and cleans uploaded media`() {
        failNotification = true
        val failure =
            assertThrows(IllegalStateException::class.java) {
                send.execute(command().copy(attachments = listOf(MessageUpload(byteArrayOf(1), "image/png", "p.png"))))
            }
        assertEquals("notification write failure", failure.message)
        assertEquals(0, publications)
        assertTrue(storage.objects.isEmpty())
    }

    @Test fun `delivery policy rechecks leave revoked access sender message scope and archive`() {
        val first = send.execute(command())
        val policy = ReadChannelMessageNotificationPolicyService(memberships, channels, repository, access, work, boundary)
        val query =
            com.diid.stayflow.communication.application.query.ReadChannelMessageNotificationPolicyQuery(
                "hotel",
                "channel",
                first.id,
                "recipient",
            )
        assertTrue(policy.execute(query).eligible)
        assertFalse(policy.execute(query.copy(staffId = "staff")).eligible)
        assertFalse(policy.execute(query.copy(staffId = "revoked")).eligible)
        assertFalse(policy.execute(query.copy(accommodationId = "other")).eligible)
        assertFalse(policy.execute(query.copy(messageId = "missing")).eligible)
        members.remove("recipient")
        assertFalse(policy.execute(query).eligible)
        members.add("recipient")
        channels.channel = channels.channel.archive(now)
        assertFalse(policy.execute(query).eligible)
    }

    @Test fun `membership requires staff and current channel read and joining archived channel fails`() {
        val join = JoinChannelService(memberships, scoped, access, work, boundary, clock)
        val leave = LeaveChannelService(memberships, scoped, access, work, boundary, clock)
        val read = ReadChannelMembershipService(memberships, scoped, access, work, boundary, clock)
        val request = ChannelCommand(actor, "hotel", "channel")
        assertTrue(join.execute(request).joined)
        assertTrue(read.execute(request).joined)
        assertFalse(leave.execute(request).joined)
        assertFalse(read.execute(request).joined)
        for (badActor in listOf(
            actor.copy(kind = "OWNER", accommodationId = null),
            actor.copy(accommodationId = "other"),
            actor.copy(id = "revoked"),
        )) {
            assertThrows(CommunicationOperationException::class.java) { join.execute(request.copy(actor = badActor)) }
        }
        val foreignScope =
            assertThrows(CommunicationOperationException::class.java) {
                join.execute(request.copy(actor = actor.copy(accommodationId = "other")))
            }
        assertEquals(CommunicationOperationFailureKind.NOT_FOUND, foreignScope.kind)
        val owner =
            assertThrows(CommunicationOperationException::class.java) {
                join.execute(request.copy(actor = actor.copy(kind = "OWNER", accommodationId = null)))
            }
        assertEquals(CommunicationOperationFailureKind.FORBIDDEN, owner.kind)
        channels.channel = channels.channel.archive(now)
        assertThrows(CommunicationOperationException::class.java) { join.execute(request) }
        assertFalse(leave.execute(request).joined)
    }

    @Test fun `staff can leave an existing membership after channel read permission is revoked`() {
        val join = JoinChannelService(memberships, scoped, access, work, boundary, clock)
        val leave = LeaveChannelService(memberships, scoped, access, work, boundary, clock)
        val request = ChannelCommand(actor, "hotel", "channel")
        assertTrue(join.execute(request).joined)
        revokedReaders += actor.id
        assertFalse(leave.execute(request).joined)
        assertFalse(actor.id in members)
    }

    @Test fun `preview labels supported image video and multiple attachments and bounds UTF8 text`() {
        val cases = listOf("image/png" to "Sent an image", "video/mp4" to "Sent a video")
        cases.forEachIndexed { index, (type, expected) ->
            send.execute(
                command().copy(
                    clientMessageId = "media-$index",
                    body = null,
                    attachments = listOf(MessageUpload(byteArrayOf(1), type, "media")),
                ),
            )
            assertEquals(expected, previews.last().second)
            assertEquals(
                mapOf("senderKind" to "STAFF", "attachmentCount" to 1, "attachmentKind" to if (index == 0) "IMAGE" else "VIDEO"),
                notificationParams.last() - "senderName",
            )
        }
        send.execute(
            command().copy(
                clientMessageId = "multi",
                body = null,
                attachments = List(2) { MessageUpload(byteArrayOf(1), "image/png", "image") },
            ),
        )
        assertEquals("Sent 2 attachments", previews.last().second)
        assertEquals(2, notificationParams.last()["attachmentCount"])
        assertFalse("attachmentKind" in notificationParams.last())
        send.execute(command("😀".repeat(500)).copy(clientMessageId = "unicode"))
        assertEquals("😀".repeat(200), previews.last().second)
        assertEquals("😀".repeat(200), notificationParams.last()["text"])
        assertEquals(
            800,
            previews
                .last()
                .second
                .toByteArray(Charsets.UTF_8)
                .size,
        )
    }

    @Test fun `missing staff profile uses staff fallback and long sender name is bounded`() {
        val message = Message.send("message", "hotel", "channel", "staff", null, "hello", "key", now, emptyList(), "hash")
        val fallback = ChannelMessageBroadcast(memberships, access, notificationPort, CommunicationProfiles { _, _ -> null }, alerts)
        fallback.sent(channels.channel, message)
        assertEquals("Staff", previews.last().first)
        // No profile name: clients localize the STAFF label instead of receiving the English fallback.
        assertEquals(mapOf("senderKind" to "STAFF", "text" to "hello"), notificationParams.last())
        val longName =
            ChannelMessageBroadcast(
                memberships,
                access,
                notificationPort,
                CommunicationProfiles {
                    _,
                    _,
                    ->
                    CommunicationProfile("😀".repeat(100), true)
                },
                alerts,
            )
        longName.sent(channels.channel, message)
        assertEquals("😀".repeat(37), previews.last().first)
        assertTrue(
            previews
                .last()
                .first
                .toByteArray(Charsets.UTF_8)
                .size <= 150,
        )
    }

    @Test fun `a guest request chat reaches its holder unjoined and while nobody holds it the dispatchers`() {
        var holder: String? = "maid"
        val tasks = CommunicationTaskContext { taskId, hotel -> TaskChannelContext(taskId, hotel, "stay", holder, false) }
        val taskAccess = ChannelAccessService(authorization, tasks)
        channels.channel = Channel.createTask("channel", "hotel", "task", "Thêm khăn", now)
        val chat = ChannelMessageBroadcast(memberships, taskAccess, notificationPort, CommunicationProfiles { _, _ -> null }, alerts)
        val guest = { id: String -> Message.send(id, "hotel", "channel", null, "stay", "Cho thêm khăn", id, now, emptyList(), "hash") }
        chat.sent(channels.channel, repository.save(guest("first")))
        // The holder never opened the chat; members who do not hold the request are left out.
        assertEquals("first" to setOf("maid"), notified.last())
        assertTrue(alerted.isEmpty())
        val policy = ReadChannelMessageNotificationPolicyService(memberships, channels, repository, taskAccess, work, boundary)
        val query =
            com.diid.stayflow.communication.application.query
                .ReadChannelMessageNotificationPolicyQuery("hotel", "channel", "first", "maid")
        assertTrue(policy.execute(query).eligible)
        assertFalse(policy.execute(query.copy(staffId = "recipient")).eligible)
        holder = null
        chat.sent(channels.channel, guest("second"))
        assertEquals(1, notified.size)
        assertEquals(listOf(listOf("hotel", "task", "second", "Cho thêm khăn")), alerted)
        // Staff writing on an unheld request alert nobody: only the guest waits for an answer.
        chat.sent(channels.channel, Message.send("staff-note", "hotel", "channel", "staff", null, "ok", "k", now, emptyList(), "hash"))
        assertEquals(1, alerted.size)
    }

    @Test fun `hotel administrators read and send in a task chat they do not hold while everyone else stays refused`() {
        var holder: String? = "maid"
        val tasks = CommunicationTaskContext { taskId, hotel -> TaskChannelContext(taskId, hotel, "stay", holder, false) }
        val hotelAuthorization =
            object : CommunicationAuthorization by authorization {
                override fun validate(
                    actor: CommunicationActor,
                    accommodationId: String,
                ) {
                    // An Owner has no hotel in its token; the real scope check binds it to the hotels it owns.
                    if (actor.kind == CommunicationActorKind.OWNER && actor.id == "owner" && accommodationId == "hotel") return
                    authorization.validate(actor, accommodationId)
                }
            }
        val administration = CommunicationTenantAdministration { who, hotel -> hotel == "hotel" && who.id in setOf("manager", "owner") }
        val taskAccess = ChannelAccessService(hotelAuthorization, tasks, administration = administration)
        channels.channel = Channel.createTask("channel", "hotel", "task", "Thêm khăn", now)
        val pushes = mutableListOf<String>()
        val chat =
            ChannelMessageBroadcast(
                memberships,
                taskAccess,
                notificationPort,
                profiles,
                alerts,
                guestNotifications = { _, _, _, message -> pushes += message },
            )
        val sendTask = SendMessageService(repository, scoped, taskAccess, storage, work, updates, boundary, clock, chat, profiles)
        val readTask = ListMessagesService(repository, scoped, taskAccess, work, boundary, profiles)
        val manager = CommunicationActorInput("STAFF", "manager", "hotel")
        val owner = CommunicationActorInput("OWNER", "owner", null)
        val sent = listOf(manager, owner).map { sendTask.execute(SendMessageCommand(it, "hotel", "channel", "key-${it.id}", "Xin chào")) }
        assertEquals(listOf("manager" to null, null to "owner"), sent.map { it.senderStaffId to it.senderOwnerId })
        listOf(manager, owner).forEach {
            assertEquals(
                2,
                readTask
                    .execute(
                        com.diid.stayflow.communication.application.query
                            .ListMessagesQuery(it, "hotel", "channel"),
                    ).size,
            )
        }
        // The guest hears every answer from the hotel side, and an administrator's answer is not an unanswered guest message.
        assertEquals(sent.map { it.id }, pushes)
        holder = null
        sendTask.execute(SendMessageCommand(owner, "hotel", "channel", "key-owner-2", "Còn đó không?"))
        assertTrue(alerted.isEmpty())
        chat.sent(channels.channel, Message.send("guest", "hotel", "channel", null, "stay", "Cho thêm khăn", "g", now, emptyList(), "hash"))
        assertEquals(1, alerted.size)
        // Neither another member of the staff, nor another hotel's manager or Owner, reads or writes it.
        listOf(
            CommunicationActorInput("STAFF", "pool", "hotel"),
            CommunicationActorInput("STAFF", "manager", "other"),
            CommunicationActorInput("OWNER", "other-owner", null),
        ).forEach {
            assertThrows(CommunicationOperationException::class.java) {
                readTask.execute(
                    com.diid.stayflow.communication.application.query
                        .ListMessagesQuery(it, "hotel", "channel"),
                )
            }
            assertThrows(CommunicationOperationException::class.java) {
                sendTask.execute(SendMessageCommand(it, "hotel", "channel", "key-${it.id}", "Xin chào"))
            }
        }
    }

    @Test fun `the channel directory lists a user's own task chats while an administrator opens any by its task`() {
        val tasks = CommunicationTaskContext { taskId, hotel -> TaskChannelContext(taskId, hotel, "stay", "maid", false) }
        val taskAccess =
            ChannelAccessService(
                authorization,
                tasks,
                administration = CommunicationTenantAdministration { who, hotel -> hotel == "hotel" && who.id == "manager" },
            )
        channels.channel = Channel.createTask("channel", "hotel", "task", "Thêm khăn", now)
        val directory =
            ListChannelsService(channels, taskAccess, authorization, work, boundary, { _, _ -> emptyMap() }, repository, profiles)

        fun query(
            who: String,
            taskId: String? = null,
        ) = com.diid.stayflow.communication.application.query
            .ListChannelsQuery(CommunicationActorInput("STAFF", who, "hotel"), "hotel", taskId = taskId)
        assertEquals(listOf("channel"), directory.execute(query("maid")).items.map { it.id })
        // Not every guest's private chat of the hotel floods a manager's channel list.
        assertTrue(directory.execute(query("manager")).items.isEmpty())
        assertEquals(listOf("channel"), directory.execute(query("manager", "task")).items.map { it.id })
        assertThrows(CommunicationOperationException::class.java) { directory.execute(query("pool", "task")) }
    }

    @Test fun `an Owner's answer in a request chat still reaches the guest push`() {
        val privateAccess =
            ChannelAccessService(
                authorization,
                CommunicationTaskContext {
                    _,
                    _,
                    ->
                    TaskChannelContext("task", "hotel", "stay", "maid", false)
                },
            )
        channels.channel = Channel.createTask("channel", "hotel", "task", "Request", now)
        repository.save(
            Message.send("owner-reply", "hotel", "channel", null, null, "Secret", "key", now, emptyList(), "hash", senderOwnerId = "owner"),
        )
        val target =
            com.diid.stayflow.communication.application.service.ReadGuestPushTargetService(
                channels,
                repository,
                privateAccess,
                work,
                boundary,
            )
        assertEquals("task", target.execute("hotel", "stay", "channel", "owner-reply")?.taskId)
    }

    @Test fun `checkout guest messages notify assigned receptionist without internal membership or task dispatch`() {
        val checkoutAccess =
            ChannelAccessService(
                authorization,
                CommunicationTaskContext { _, _ -> null },
                checkouts =
                    CommunicationCheckoutContext { _, hotel ->
                        CheckoutChannelContext(hotel, "stay", "reception", false)
                    },
            )
        channels.channel = Channel.createCheckout("channel", "hotel", "stay", "Trả phòng", now)
        val chat =
            ChannelMessageBroadcast(
                memberships,
                checkoutAccess,
                notificationPort,
                CommunicationProfiles {
                    _,
                    _,
                    ->
                    null
                },
                alerts,
            )
        val message =
            repository.save(
                Message.send(
                    "checkout-message",
                    "hotel",
                    "channel",
                    null,
                    "stay",
                    "Tôi đã sẵn sàng",
                    "checkout-key",
                    now,
                    emptyList(),
                    "hash",
                ),
            )
        chat.sent(channels.channel, message)
        assertEquals("checkout-message" to setOf("reception"), notified.single())
        assertTrue(alerted.isEmpty())
        val policy = ReadChannelMessageNotificationPolicyService(memberships, channels, repository, checkoutAccess, work, boundary)
        val query =
            com.diid.stayflow.communication.application.query.ReadChannelMessageNotificationPolicyQuery(
                "hotel",
                "channel",
                message.id,
                "reception",
            )
        assertTrue(policy.execute(query).eligible)
        assertFalse(policy.execute(query.copy(staffId = "recipient")).eligible)
    }

    @Test fun `direct checkout channel lookup reflects read only lifecycle without changing persisted history`() {
        var readOnly = false
        val checkoutAccess =
            ChannelAccessService(
                authorization,
                CommunicationTaskContext { _, _ -> null },
                checkouts =
                    CommunicationCheckoutContext { _, hotel ->
                        CheckoutChannelContext(hotel, "stay", "reception", readOnly)
                    },
            )
        channels.channel = Channel.createCheckout("channel", "hotel", "stay", "Trả phòng", now)
        val original = channels.channel
        val read = ReadChannelService(scoped, checkoutAccess, work, boundary, ChannelMessageMetrics { _, _ -> emptyMap() })
        val command = ChannelCommand(CommunicationActorInput("STAFF", "reception", "hotel"), "hotel", "channel")
        assertTrue(read.execute(command).active)
        readOnly = true
        val result = read.execute(command)
        assertFalse(result.active)
        assertEquals("stay", result.checkoutReservationId)
        assertEquals(original, channels.channel)
        assertTrue(channels.channel.active)
        checkoutAccess.requireRead(CommunicationActor(CommunicationActorKind.STAFF, "reception", "hotel"), channels.channel)
        assertThrows(CommunicationFailure::class.java) {
            checkoutAccess.requireWrite(CommunicationActor(CommunicationActorKind.STAFF, "reception", "hotel"), channels.channel)
        }
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.CsvSource(
        "STAFF,manager,true",
        "OWNER,owner,true",
        "STAFF,receptionist,false",
        "STAFF,holder,true",
    )
    fun `directory exposes open checkout chats only to readers authorized by the channel policy`(
        kind: String,
        id: String,
        visible: Boolean,
    ) {
        var readOnly = false
        val checkoutAuthorization =
            object : CommunicationAuthorization by authorization {
                override fun validate(
                    actor: CommunicationActor,
                    accommodationId: String,
                ) {
                    if (actor.kind == CommunicationActorKind.OWNER) {
                        communicationRequire(
                            actor.id == "owner" && accommodationId == "hotel",
                            CommunicationFailureKind.FORBIDDEN,
                            "Wrong owner",
                        )
                    } else {
                        authorization.validate(actor, accommodationId)
                    }
                }
            }
        val checkoutAccess =
            ChannelAccessService(
                checkoutAuthorization,
                CommunicationTaskContext { _, _ -> null },
                checkouts = CommunicationCheckoutContext { _, hotel -> CheckoutChannelContext(hotel, "stay", "holder", readOnly) },
                administration = CommunicationTenantAdministration { actor, _ -> actor.id in setOf("manager", "owner") },
            )
        channels.channel = Channel.createCheckout("checkout", "hotel", "stay", "Trả phòng", now)
        val directory =
            ListChannelsService(
                channels,
                checkoutAccess,
                checkoutAuthorization,
                work,
                boundary,
                { _, _ -> emptyMap() },
                repository,
                profiles,
            )
        val query =
            com.diid.stayflow.communication.application.query
                .ListChannelsQuery(CommunicationActorInput(kind, id, if (kind == "OWNER") null else "hotel"), "hotel")
        assertEquals(if (visible) listOf("checkout") else emptyList<String>(), directory.execute(query).items.map { it.id })
        // Closing the owning request immediately removes it, even while its persisted channel remains active.
        readOnly = true
        assertTrue(channels.channel.active)
        assertTrue(directory.execute(query).items.isEmpty())
        readOnly = false
        channels.channel = channels.channel.archive(now)
        assertTrue(directory.execute(query).items.isEmpty())
    }

    @Test fun `message responses use current staff name for send edit and idempotent retry`() {
        val first = send.execute(command())
        assertEquals("Lan", first.senderName)
        profileRows["staff"] = CommunicationProfile("Linh", false)
        assertEquals("Linh", edit.execute(EditMessageCommand(actor, "hotel", "channel", first.id, "edited")).senderName)
        assertEquals("Linh", send.execute(command()).senderName)
        assertTrue(profileReads.all { it == "hotel" to "staff" })
    }

    @Test fun `list resolves each sender once including missing profiles and retains inactive names`() {
        profileRows["inactive"] = CommunicationProfile("Former colleague", false)
        listOf("staff", "staff", "inactive", "missing", "missing", null).forEachIndexed { index, sender ->
            repository.save(
                Message.send(
                    "m$index",
                    "hotel",
                    "channel",
                    sender,
                    if (sender == null) "guest" else null,
                    "hello",
                    "key$index",
                    now,
                    emptyList(),
                    "hash",
                ),
            )
        }
        val result =
            list.execute(
                com.diid.stayflow.communication.application.query
                    .ListMessagesQuery(actor, "hotel", "channel"),
            )
        assertEquals(listOf("Lan", "Lan", "Former colleague", null, null, null), result.map { it.senderName })
        assertEquals(listOf("hotel" to "staff", "hotel" to "inactive", "hotel" to "missing"), profileReads)
    }

    @Test fun `channel list previews the newest message with its sender, and none before the first message`() {
        val channelList = ListChannelsService(channels, access, authorization, work, boundary, { _, _ -> emptyMap() }, repository, profiles)
        val query =
            com.diid.stayflow.communication.application.query
                .ListChannelsQuery(actor, "hotel")
        assertNull(
            channelList
                .execute(query)
                .items
                .single()
                .lastMessage,
        )
        listOf("m1" to "first", "m2" to "latest").forEach { (id, body) ->
            repository.save(Message.send(id, "hotel", "channel", "staff", null, body, "key-$id", now, emptyList(), "hash"))
        }
        val preview =
            channelList
                .execute(query)
                .items
                .single()
                .lastMessage!!
        assertEquals("latest", preview.body)
        assertEquals("Lan", preview.senderName)
    }

    @Test fun `denied channel and foreign scope never read sender profiles`() {
        send.execute(command())
        profileReads.clear()
        for (denied in listOf(actor.copy(id = "revoked"), actor.copy(accommodationId = "other"))) {
            assertThrows(CommunicationOperationException::class.java) {
                list.execute(
                    com.diid.stayflow.communication.application.query
                        .ListMessagesQuery(denied, "hotel", "channel"),
                )
            }
        }
        assertTrue(profileReads.isEmpty())
    }

    @Test fun `staff private reply queues guest push even with no staff recipients`() {
        members.clear()
        val privateAccess =
            ChannelAccessService(
                authorization,
                CommunicationTaskContext { _, _ ->
                    TaskChannelContext("task", "hotel", "stay", "staff", false)
                },
            )
        val pushes = mutableListOf<List<String>>()
        val broadcast =
            ChannelMessageBroadcast(
                memberships,
                privateAccess,
                notificationPort,
                profiles,
                CommunicationGuestMessageAlerts { _, _, _, _ -> },
                guestNotifications = { hotel, stay, channel, message -> pushes += listOf(hotel, stay, channel, message) },
            )
        val channel = Channel.createTask("channel", "hotel", "task", "Request", now)
        val message = Message.send("reply", "hotel", "channel", "staff", null, "Private", "key", now, emptyList(), "hash")
        broadcast.sent(channel, message)
        assertEquals(listOf(listOf("hotel", "stay", "channel", "reply")), pushes)
        assertTrue(notified.isEmpty())
        broadcast.sent(channel.archive(now), message)
        broadcast.sent(channels.channel, message)
        broadcast.sent(channel, Message.send("guest", "hotel", "channel", null, "stay", "Hi", "g", now, emptyList(), "hash"))
        assertEquals(1, pushes.size)
    }

    @Test fun `guest push target rechecks saved message ownership tenant and current request state`() {
        var readOnly = false
        val privateAccess =
            ChannelAccessService(
                authorization,
                CommunicationTaskContext { _, _ ->
                    TaskChannelContext("task", "hotel", "stay", "staff", readOnly)
                },
            )
        channels.channel = Channel.createTask("channel", "hotel", "task", "Request", now)
        repository.save(Message.send("reply", "hotel", "channel", "staff", null, "Secret", "key", now, emptyList(), "hash"))
        val target =
            com.diid.stayflow.communication.application.service.ReadGuestPushTargetService(
                channels,
                repository,
                privateAccess,
                work,
                boundary,
            )
        assertEquals("task", target.execute("hotel", "stay", "channel", "reply")?.taskId)
        assertNull(target.execute("hotel", "other-stay", "channel", "reply"))
        assertNull(target.execute("other-hotel", "stay", "channel", "reply"))
        assertNull(target.execute("hotel", "stay", "channel", "missing"))
        repository.save(Message.send("guest", "hotel", "channel", null, "stay", "Hello", "g", now, emptyList(), "hash"))
        assertNull(target.execute("hotel", "stay", "channel", "guest"))
        repository.save(Message.send("foreign", "hotel", "other-channel", "staff", null, "Secret", "f", now, emptyList(), "hash"))
        assertNull(target.execute("hotel", "stay", "channel", "foreign"))
        readOnly = true
        assertNull(target.execute("hotel", "stay", "channel", "reply"))
        assertEquals("task", target.execute("hotel", "stay", "channel", "reply", requireWritable = false)?.taskId)
        readOnly = false
        channels.channel = channels.channel.archive(now)
        assertNull(target.execute("hotel", "stay", "channel", "reply"))
    }

    @Test fun `checkout push stops when generation closes or owning guest loses scope`() {
        var closed = false
        var revoked = false
        val guestAuthorization =
            object : CommunicationAuthorization by authorization {
                override fun validate(
                    actor: CommunicationActor,
                    accommodationId: String,
                ) {
                    communicationRequire(!revoked, CommunicationFailureKind.UNAUTHENTICATED, "Revoked stay")
                    authorization.validate(actor, accommodationId)
                }
            }
        val checkoutAccess =
            ChannelAccessService(
                guestAuthorization,
                CommunicationTaskContext { _, _ -> null },
                checkouts = CommunicationCheckoutContext { _, _ -> CheckoutChannelContext("hotel", "stay", "staff", closed) },
            )
        val channel = Channel.createCheckout("checkout", "hotel", "stay", "Checkout", now)
        assertEquals("stay", checkoutAccess.guestRecipient(channel))
        closed = true
        assertNull(checkoutAccess.guestRecipient(channel))
        closed = false
        revoked = true
        assertNull(checkoutAccess.guestRecipient(channel))
    }

    private class MemoryWork : CommunicationUnitOfWork {
        private val rollback = mutableListOf<() -> Unit>()

        override fun <T> execute(block: () -> T): T = block()

        override fun afterRollback(action: () -> Unit) {
            rollback += action
        }

        fun rollback() {
            rollback.forEach { it() }
        }
    }

    private class MemoryChannels(
        var channel: Channel,
    ) : ChannelRepository {
        var locks = 0

        override fun find(
            id: String,
            lock: Boolean,
        ) = channel.takeIf { it.id == id }.also { if (lock) locks++ }

        override fun findScoped(
            accommodationId: String,
            id: String,
            lock: Boolean,
        ) = channel
            .takeIf {
                it.id == id &&
                    it.accommodationId == accommodationId
            }.also { if (lock) locks++ }

        override fun findTask(taskId: String) = channel.takeIf { it.taskId == taskId }

        override fun list(
            accommodationId: String,
            afterId: String?,
            limit: Int,
        ) = listOf(channel)

        override fun save(channel: Channel) = channel.also { this.channel = it }
    }

    private class MemoryMessages : MessageRepository {
        val rows = mutableMapOf<String, Message>()
        var fail = false

        override fun find(id: String) = rows[id]

        override fun findClientMessage(
            channelId: String,
            clientMessageId: String,
        ) = rows.values.find {
            it.channelId == channelId &&
                it.clientMessageId == clientMessageId
        }

        override fun list(
            channelId: String,
            afterId: String?,
            limit: Int,
        ) = rows.values.filter { it.channelId == channelId }.take(limit)

        override fun latest(channelIds: Collection<String>) =
            rows.values
                .filter { it.channelId in channelIds }
                .groupBy { it.channelId }
                .mapValues { (_, messages) -> messages.maxWith(compareBy<Message>({ it.createdAt }, { it.id })) }

        override fun save(message: Message): Message {
            check(!fail) { "write failure" }
            rows[message.id] = message
            return message
        }
    }

    private class MemoryStorage : MessageMediaStorage {
        val objects = mutableMapOf<String, ByteArray>()
        var calls = 0
        var reportedType: String? = null
        var reportedSize: Long? = null

        override fun store(
            content: ByteArray,
            claimedMediaType: String?,
            originalFilename: String?,
        ): StoredMessageMedia {
            calls++
            val key = "blob-${objects.size}"
            objects[key] =
                content
            return StoredMessageMedia(key, reportedType ?: claimedMediaType!!, reportedSize ?: content.size.toLong())
        }

        override fun read(storageKey: String) = ByteArrayInputStream(objects[storageKey]!!)

        override fun exists(storageKey: String) = storageKey in objects

        override fun remove(storageKey: String) {
            objects.remove(storageKey)
        }

        override fun digest(content: ByteArray) = content.joinToString(",")
    }
}
