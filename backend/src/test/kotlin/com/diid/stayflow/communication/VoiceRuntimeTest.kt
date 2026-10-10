package com.diid.stayflow.communication

import com.diid.stayflow.communication.adapter.outbound.voice.LiveKitVoiceMedia
import com.diid.stayflow.communication.application.command.LeaveVoiceSessionCommand
import com.diid.stayflow.communication.application.command.VoiceChannelCommand
import com.diid.stayflow.communication.application.command.VoiceSessionCommand
import com.diid.stayflow.communication.application.port.outbound.CommunicationAuthorization
import com.diid.stayflow.communication.application.port.outbound.CommunicationProfile
import com.diid.stayflow.communication.application.port.outbound.CommunicationProfiles
import com.diid.stayflow.communication.application.port.outbound.CommunicationStaffActivity
import com.diid.stayflow.communication.application.port.outbound.CommunicationSubscription
import com.diid.stayflow.communication.application.port.outbound.CommunicationTaskContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.CommunicationUpdates
import com.diid.stayflow.communication.application.port.outbound.RuntimeTelemetry
import com.diid.stayflow.communication.application.port.outbound.VoiceJoinRejections
import com.diid.stayflow.communication.application.port.outbound.VoiceMedia
import com.diid.stayflow.communication.application.query.VoiceHistoryQuery
import com.diid.stayflow.communication.application.result.CommunicationOperationException
import com.diid.stayflow.communication.application.result.CommunicationOperationFailureKind
import com.diid.stayflow.communication.application.service.ChannelAccessService
import com.diid.stayflow.communication.application.service.CommunicationBoundary
import com.diid.stayflow.communication.application.service.JoinVoiceChannelService
import com.diid.stayflow.communication.application.service.LeaveVoiceSessionService
import com.diid.stayflow.communication.application.service.OpenVoiceChannelService
import com.diid.stayflow.communication.application.service.ReadVoiceHistoryService
import com.diid.stayflow.communication.application.service.ReadVoiceParticipantsService
import com.diid.stayflow.communication.application.service.ReconcileVoiceService
import com.diid.stayflow.communication.application.service.VoiceAccessService
import com.diid.stayflow.communication.application.service.toActorInput
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.model.CommunicationActorKind
import com.diid.stayflow.communication.domain.model.VoiceEndReason
import com.diid.stayflow.communication.domain.model.VoiceSession
import com.diid.stayflow.communication.domain.port.outbound.ChannelMembershipRepository
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import com.diid.stayflow.communication.domain.port.outbound.VoiceSessionRepository
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.nimbusds.jwt.SignedJWT
import com.sun.net.httpserver.HttpServer
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.after
import org.mockito.Mockito.mock
import org.mockito.Mockito.only
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.verifyNoMoreInteractions
import org.mockito.Mockito.`when`
import java.net.InetAddress
import java.net.InetSocketAddress
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset

class VoiceRuntimeTest {
    private val instant = Instant.parse("2026-09-07T00:00:00Z")
    private val clock = Clock.fixed(instant, ZoneOffset.UTC)
    private val actor = CommunicationActor(CommunicationActorKind.STAFF, "staff-a", "hotel")
    private val channel = Channel.createInternal("channel", "hotel", "Internal", null, 0, "manager", instant).openVoice(instant)
    private val work =
        object : CommunicationUnitOfWork {
            override fun <T> execute(block: () -> T) = block()

            override fun afterRollback(action: () -> Unit) {}
        }
    private val auth =
        object : CommunicationAuthorization {
            override fun validate(
                actor: CommunicationActor,
                accommodationId: String,
            ) {
                communicationRequire(actor.accommodationId == accommodationId, CommunicationFailureKind.FORBIDDEN, "scope")
            }

            override fun requireCapability(
                actor: CommunicationActor,
                accommodationId: String,
                capability: String,
                lock: Boolean,
            ) {}
        }
    private val channels = mock(ChannelRepository::class.java)
    private val sessions = MemorySessions()
    private val memberships = mock(ChannelMembershipRepository::class.java)
    private val access = ChannelAccessService(auth, CommunicationTaskContext { _, _ -> null })
    private var voiceIncluded = true
    private val subscription =
        object : CommunicationSubscription {
            override fun requireAssigned(accommodationId: String) {}

            override fun requireFeature(
                accommodationId: String,
                permission: String,
            ) {
                assertEquals("hotel" to "communication.voice.use", accommodationId to permission)
                if (!voiceIncluded) {
                    throw CommunicationFailure("SUBSCRIPTION_FEATURE_UNAVAILABLE", CommunicationFailureKind.FORBIDDEN, "excluded")
                }
            }
        }
    private val voiceAccess = VoiceAccessService(channels, sessions, access, subscription)
    private val media = LiveKitVoiceMedia("ws://localhost:7880", "test-key", "a".repeat(32), jacksonObjectMapper(), clock)
    private val rejections = mutableListOf<String>()

    private fun join() =
        JoinVoiceChannelService(
            sessions,
            voiceAccess,
            work,
            media,
            CommunicationUpdates { _, _ -> },
            CommunicationBoundary(),
            clock,
            memberships,
            VoiceJoinRejections { channelId, actorKind, code -> rejections += "$channelId $actorKind $code" },
        )

    private fun leave() =
        LeaveVoiceSessionService(sessions, voiceAccess, work, CommunicationUpdates { _, _ -> }, CommunicationBoundary(), clock)

    private fun leaving(reason: String?) =
        LeaveVoiceSessionCommand(VoiceSessionCommand(actor.toActorInput(), "hotel", "channel", "s"), reason)

    @Test fun `different staff get simultaneous sessions with audio-only grants and no floor lock`() {
        `when`(channels.findScoped("hotel", "channel", true)).thenReturn(channel)
        val a = join().execute(VoiceChannelCommand(actor.toActorInput(), "hotel", "channel"))
        val b = join().execute(VoiceChannelCommand(actor.copy(id = "staff-b").toActorInput(), "hotel", "channel"))
        verify(memberships).join("hotel", "channel", "staff-a", instant)
        verify(memberships).join("hotel", "channel", "staff-b", instant)
        assertNotEquals(a.session.id, b.session.id)
        assertEquals(2, sessions.rows.values.count { it.leftAt == null })
        for (result in listOf(a, b)) {
            val grants = SignedJWT.parse(result.accessToken).jwtClaimsSet.getJSONObjectClaim("video")
            assertEquals(true, grants["canPublish"])
            assertEquals(true, grants["canSubscribe"])
            assertEquals(false, grants["canPublishData"])
            assertEquals(listOf("microphone"), grants["canPublishSources"])
            assertEquals(instant.plusSeconds(120), result.tokenExpiresAt)
        }
    }

    @Test fun `participant projection deduplicates staff and uses lease rather than provider token expiry`() {
        `when`(channels.findScoped("hotel", "channel", false)).thenReturn(channel)
        sessions.save(VoiceSession.join("a1", "hotel", "channel", "staff-a", instant.minusSeconds(10), "a1", instant.minusSeconds(1)))
        sessions.save(VoiceSession.join("a2", "hotel", "channel", "staff-a", instant.minusSeconds(5), "a2", instant.minusSeconds(1)))
        sessions.save(VoiceSession.join("old", "hotel", "channel", "staff-b", instant.minusSeconds(60), "old", instant.plusSeconds(120)))
        val reads = mutableListOf<String>()
        val profiles =
            CommunicationProfiles { scope, id ->
                assertEquals("hotel", scope)
                reads += id
                CommunicationProfile("Mai", true)
            }
        val reader = ReadVoiceParticipantsService(sessions, voiceAccess, profiles, access, work, CommunicationBoundary(), clock)
        val query =
            com.diid.stayflow.communication.application.query
                .VoiceParticipantsQuery(actor.toActorInput(), "hotel", "channel")
        val result = reader.execute(query)
        assertEquals(1, result.count)
        assertEquals("Mai", result.participants.single().name)
        assertEquals(listOf("staff-a"), reads)
        assertEquals(3, sessions.rows.size)
        assertTrue(sessions.rows.values.all { it.leftAt == null })
        `when`(channels.findScoped("hotel", "channel", false)).thenReturn(channel.closeVoice(instant))
        assertEquals(0, reader.execute(query).count)
        `when`(channels.findScoped("hotel", "channel", false)).thenReturn(channel.archive(instant))
        assertEquals(0, reader.execute(query).count)
    }

    @Test fun `voice history and presence need a plan that includes voice`() {
        `when`(channels.findScoped("hotel", "channel", false)).thenReturn(channel)
        sessions.save(VoiceSession.join("a1", "hotel", "channel", "staff-a", instant.minusSeconds(10), "a1", instant.minusSeconds(1)))
        val history = ReadVoiceHistoryService(sessions, voiceAccess, work, CommunicationBoundary())
        val participants =
            ReadVoiceParticipantsService(
                sessions,
                voiceAccess,
                { _, _ -> CommunicationProfile("Mai", true) },
                access,
                work,
                CommunicationBoundary(),
                clock,
            )
        val historyQuery = VoiceHistoryQuery(actor.toActorInput(), "hotel", "channel")
        val participantsQuery =
            com.diid.stayflow.communication.application.query
                .VoiceParticipantsQuery(actor.toActorInput(), "hotel", "channel")
        assertEquals(1, history.execute(historyQuery).size)
        voiceIncluded = false
        listOf({ history.execute(historyQuery) }, { participants.execute(participantsQuery) }).forEach { read ->
            val refused = assertThrows(CommunicationOperationException::class.java) { read() }
            assertEquals(CommunicationOperationFailureKind.FORBIDDEN to "SUBSCRIPTION_FEATURE_UNAVAILABLE", refused.kind to refused.code)
        }
    }

    @Test fun `task chat and closed voice reject join without creating session`() {
        `when`(channels.findScoped("hotel", "channel", true)).thenReturn(Channel.createTask("channel", "hotel", "task", "Task", instant))
        assertEquals(
            CommunicationOperationFailureKind.FORBIDDEN,
            assertThrows(CommunicationOperationException::class.java) {
                join().execute(VoiceChannelCommand(actor.toActorInput(), "hotel", "channel"))
            }.kind,
        )
        `when`(channels.findScoped("hotel", "channel", true)).thenReturn(channel.closeVoice(instant))
        assertEquals(
            CommunicationOperationFailureKind.CONFLICT,
            assertThrows(CommunicationOperationException::class.java) {
                join().execute(VoiceChannelCommand(actor.toActorInput(), "hotel", "channel"))
            }.kind,
        )
        assertTrue(sessions.rows.isEmpty())
        verifyNoInteractions(memberships)
        assertEquals(listOf("channel STAFF COMMUNICATION_FORBIDDEN", "channel STAFF COMMUNICATION_VOICE_CLOSED"), rejections)
    }

    @Test fun `a refused join is reported with the channel, the kind of actor and the failure code only`() {
        `when`(channels.findScoped("hotel", "channel", true)).thenReturn(channel)
        val outsider = actor.copy(accommodationId = "other-hotel")
        assertThrows(CommunicationOperationException::class.java) {
            join().execute(VoiceChannelCommand(outsider.toActorInput(), "hotel", "channel"))
        }
        assertEquals(listOf("channel STAFF COMMUNICATION_FORBIDDEN"), rejections)
        join().execute(VoiceChannelCommand(actor.toActorInput(), "hotel", "channel"))
        assertEquals(1, rejections.size)
    }

    @Test fun `a client says why it left and a normal leave is recorded as left`() {
        `when`(channels.findScoped("hotel", "channel", true)).thenReturn(channel)
        val expected =
            mapOf<String?, VoiceEndReason>(
                null to VoiceEndReason.LEFT,
                "CONNECT_TIMEOUT" to VoiceEndReason.CONNECT_TIMEOUT,
                "MICROPHONE_DENIED" to VoiceEndReason.MICROPHONE_DENIED,
            )
        for ((reported, recorded) in expected) {
            sessions.save(VoiceSession.join("s", "hotel", "channel", "staff-a", instant, "s", instant.plusSeconds(120)))
            leave().execute(leaving(reported))
            assertEquals(recorded, sessions.find("s")!!.endReason, "reported $reported")
            assertEquals(instant, sessions.find("s")!!.leftAt)
            sessions.rows.clear()
        }
    }

    @Test fun `a client cannot report a reason only the server may record or one that does not exist`() {
        `when`(channels.findScoped("hotel", "channel", true)).thenReturn(channel)
        sessions.save(VoiceSession.join("s", "hotel", "channel", "staff-a", instant, "s", instant.plusSeconds(120)))
        for (reason in listOf("ACCESS_REVOKED", "LEASE_EXPIRED", "VOICE_CLOSED", "connect_timeout", "NOPE", "")) {
            val failure = assertThrows(CommunicationOperationException::class.java) { leave().execute(leaving(reason)) }
            assertEquals(CommunicationOperationFailureKind.INVALID_INPUT, failure.kind, reason)
            assertEquals(mapOf<String, Any>("field" to "reason"), failure.params, reason)
        }
        assertEquals(null, sessions.find("s")!!.leftAt)
        assertEquals(null, sessions.find("s")!!.endReason)
    }

    @Test fun `a session that was already closed keeps its first reason`() {
        `when`(channels.findScoped("hotel", "channel", true)).thenReturn(channel)
        sessions.save(VoiceSession.join("s", "hotel", "channel", "staff-a", instant, "s", instant.plusSeconds(120)))
        leave().execute(leaving("CONNECT_FAILED"))
        leave().execute(leaving("CLIENT_ERROR"))
        assertEquals(VoiceEndReason.CONNECT_FAILED, sessions.find("s")!!.endReason)
    }

    @Test fun `lease deadline is enforced without scheduler and cannot be revived`() {
        val s = VoiceSession.join("s", "hotel", "channel", "staff-a", instant, "s", instant.plusSeconds(120))
        assertEquals(instant.plusSeconds(59), s.heartbeat(instant.plusSeconds(59), Duration.ofSeconds(60)).lastSeenAt)
        assertThrows(CommunicationFailure::class.java) { s.heartbeat(instant.plusSeconds(60), Duration.ofSeconds(60)) }
        assertThrows(CommunicationFailure::class.java) { s.close(instant, VoiceEndReason.LEFT).heartbeat(instant, Duration.ofSeconds(60)) }
    }

    @Test fun `unconfigured provider fails explicitly before opening channel`() {
        `when`(channels.findScoped("hotel", "channel", true)).thenReturn(channel.closeVoice(instant))
        val open =
            OpenVoiceChannelService(
                channels,
                voiceAccess,
                work,
                LiveKitVoiceMedia("", "", "", jacksonObjectMapper(), clock),
                CommunicationUpdates {
                    _,
                    _,
                    ->
                },
                CommunicationBoundary(),
                clock,
                CommunicationStaffActivity { _, _, _, _, _ -> },
            )
        val failure =
            assertThrows(CommunicationOperationException::class.java) {
                open.execute(VoiceChannelCommand(actor.toActorInput(), "hotel", "channel"))
            }
        assertEquals(CommunicationOperationFailureKind.UNAVAILABLE, failure.kind)
        assertEquals("COMMUNICATION_VOICE_UNAVAILABLE", failure.code)
        verify(channels).findScoped("hotel", "channel", true)
        verifyNoMoreInteractions(channels)
    }

    @Test fun `every way the provider is missing or unreachable answers one voice unavailable code`() {
        val session = VoiceSession.join("s", "hotel", "channel", "staff-a", instant, "s", instant.plusSeconds(120))
        val withoutPublicUrl =
            LiveKitVoiceMedia("", "test-key", "a".repeat(32), jacksonObjectMapper(), clock, internalUrl = "http://localhost:7880")
        val unreachable = LiveKitVoiceMedia("ws://localhost:1", "test-key", "a".repeat(32), jacksonObjectMapper(), clock)
        for (provider in listOf(LiveKitVoiceMedia("", "", "", jacksonObjectMapper(), clock), withoutPublicUrl)) {
            assertEquals("COMMUNICATION_VOICE_UNAVAILABLE", assertThrows(CommunicationFailure::class.java) { provider.issue(session) }.code)
        }
        for (call in listOf({ unreachable.participants("channel") }, { unreachable.remove("channel", "s") })) {
            val failure = assertThrows(CommunicationFailure::class.java) { call() }
            assertEquals(CommunicationFailureKind.UNAVAILABLE, failure.kind)
            assertEquals("COMMUNICATION_VOICE_UNAVAILABLE", failure.code)
        }
        val rejecting = HttpServer.create(InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0)
        rejecting.createContext("/") { exchange ->
            exchange.sendResponseHeaders(500, -1)
            exchange.close()
        }
        rejecting.start()
        try {
            val rejected =
                LiveKitVoiceMedia("ws://localhost:${rejecting.address.port}", "test-key", "a".repeat(32), jacksonObjectMapper(), clock)
            assertEquals(
                "COMMUNICATION_VOICE_UNAVAILABLE",
                assertThrows(CommunicationFailure::class.java) { rejected.participants("channel") }.code,
            )
        } finally {
            rejecting.stop(0)
        }
    }

    @Test fun `reconciliation closes expired sessions and evicts unknown or previously left participants`() {
        `when`(channels.find("channel", true)).thenReturn(channel)
        sessions.save(VoiceSession.join("stale", "hotel", "channel", "staff-a", instant.minusSeconds(60), "stale", instant.plusSeconds(60)))
        val removed = mutableListOf<String>()
        val provider =
            object : VoiceMedia {
                override fun requireAvailable() {}

                override fun issue(session: VoiceSession) = media.issue(session)

                override fun participants(channelId: String) = setOf("stale", "forged")

                override fun remove(
                    channelId: String,
                    identity: String,
                ) {
                    removed += identity
                }
            }
        ReconcileVoiceService(sessions, channels, access, provider, work, clock, RuntimeTelemetry { _, _, _ -> }).execute()
        assertEquals(setOf("stale", "forged"), removed.toSet())
        assertEquals(instant, sessions.find("stale")!!.leftAt)
        assertEquals(VoiceEndReason.LEASE_EXPIRED, sessions.find("stale")!!.endReason)
    }

    @Test fun `reconciliation records why each session lost its place`() {
        sessions.save(VoiceSession.join("closed-voice", "hotel", "closed", "staff-a", instant, "closed-voice", instant.plusSeconds(120)))
        sessions.save(VoiceSession.join("revoked", "hotel", "open", "staff-a", instant, "revoked", instant.plusSeconds(120)))
        sessions.save(VoiceSession.join("kept", "hotel", "open", "staff-b", instant, "kept", instant.plusSeconds(120)))
        `when`(channels.find("closed", true)).thenReturn(Channel.createInternal("closed", "hotel", "Closed", null, 0, "manager", instant))
        `when`(
            channels.find("open", true),
        ).thenReturn(Channel.createInternal("open", "hotel", "Open", null, 0, "manager", instant).openVoice(instant))
        val revokingAuth =
            object : CommunicationAuthorization by auth {
                override fun validate(
                    actor: CommunicationActor,
                    accommodationId: String,
                ) = communicationRequire(actor.id != "staff-a", CommunicationFailureKind.FORBIDDEN, "revoked")
            }
        val provider =
            object : VoiceMedia {
                override fun requireAvailable() {}

                override fun issue(session: VoiceSession) = media.issue(session)

                override fun participants(channelId: String) = emptySet<String>()

                override fun remove(
                    channelId: String,
                    identity: String,
                ) {}
            }
        val revoking = ChannelAccessService(revokingAuth, CommunicationTaskContext { _, _ -> null })
        ReconcileVoiceService(sessions, channels, revoking, provider, work, clock, RuntimeTelemetry { _, _, _ -> }).execute()
        assertEquals(VoiceEndReason.VOICE_CLOSED, sessions.find("closed-voice")!!.endReason)
        assertEquals(VoiceEndReason.ACCESS_REVOKED, sessions.find("revoked")!!.endReason)
        assertEquals(null, sessions.find("kept")!!.leftAt)
        assertEquals(null, sessions.find("kept")!!.endReason)
    }

    @Test fun `closed history remains checked after original token expiry and previous removal`() {
        `when`(channels.find("channel", true)).thenReturn(channel.closeVoice(instant))
        val closed =
            VoiceSession.rehydrate(
                "reconnected",
                "hotel",
                "channel",
                "staff-a",
                instant.minusSeconds(1800),
                instant.minusSeconds(1200),
                instant.minusSeconds(1200),
                "reconnected",
                instant.minusSeconds(1000),
                instant.minusSeconds(900),
            )
        sessions.save(closed)
        val removed = mutableListOf<String>()
        val provider =
            object : VoiceMedia {
                override fun requireAvailable() {}

                override fun issue(session: VoiceSession) = media.issue(session)

                override fun participants(channelId: String) = setOf("reconnected")

                override fun remove(
                    channelId: String,
                    identity: String,
                ) {
                    removed += identity
                }
            }
        ReconcileVoiceService(sessions, channels, access, provider, work, clock, RuntimeTelemetry { _, _, _ -> }).execute()
        assertEquals(listOf("reconnected"), removed)
        assertEquals(closed.leftAt, sessions.find("reconnected")!!.leftAt)
        assertEquals(instant, sessions.find("reconnected")!!.removedAt)
    }

    @Test fun `one provider room failure does not starve subsequent rooms`() {
        sessions.save(VoiceSession.join("bad", "hotel", "a", "staff-a", instant, "bad", instant.plusSeconds(120)))
        sessions.save(VoiceSession.join("good", "hotel", "b", "staff-a", instant, "good", instant.plusSeconds(120)))
        `when`(channels.find("b", true)).thenReturn(Channel.createInternal("b", "hotel", "Internal", null, 0, "manager", instant))
        val removed = mutableListOf<String>()
        val failures = mutableListOf<String>()
        val provider =
            object : VoiceMedia {
                override fun requireAvailable() {}

                override fun issue(session: VoiceSession) = media.issue(session)

                override fun participants(channelId: String): Set<String> {
                    if (channelId == "a") throw IllegalStateException("provider unavailable")
                    return setOf("good")
                }

                override fun remove(
                    channelId: String,
                    identity: String,
                ) {
                    removed += identity
                }
            }
        ReconcileVoiceService(sessions, channels, access, provider, work, clock, RuntimeTelemetry { _, id, _ -> failures += id }).execute()
        assertEquals(listOf("a"), failures)
        assertEquals(listOf("good"), removed)
    }

    class MemorySessions : VoiceSessionRepository {
        val rows = linkedMapOf<String, VoiceSession>()

        override fun find(id: String) = rows[id]

        override fun active(
            channelId: String,
            staffId: String,
        ) = rows.values.find {
            it.channelId == channelId && it.staffId == staffId && it.leftAt == null
        }

        override fun save(session: VoiceSession): VoiceSession {
            rows[session.id] = session
            return session
        }

        override fun history(
            channelId: String,
            before: String?,
            limit: Int,
        ) = rows.values.filter { it.channelId == channelId }.take(limit)

        override fun activeInChannel(channelId: String) = rows.values.filter { it.channelId == channelId && it.leftAt == null }

        override fun channelIds(
            after: String?,
            limit: Int,
        ) = rows.values
            .map {
                it.channelId
            }.distinct()
            .sorted()
            .filter { after == null || it > after }
            .take(limit)
    }
}
