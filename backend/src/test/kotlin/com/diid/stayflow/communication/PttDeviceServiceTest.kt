package com.diid.stayflow.communication

import com.diid.stayflow.communication.application.command.RegisterPttDeviceCommand
import com.diid.stayflow.communication.application.command.RevokePttDeviceCommand
import com.diid.stayflow.communication.application.port.outbound.CommunicationAuthorization
import com.diid.stayflow.communication.application.port.outbound.CommunicationStaff
import com.diid.stayflow.communication.application.port.outbound.CommunicationStaffContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationSubscription
import com.diid.stayflow.communication.application.port.outbound.CommunicationTaskContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.PttPushTransport
import com.diid.stayflow.communication.application.service.ChannelAccessService
import com.diid.stayflow.communication.application.service.PttDeviceService
import com.diid.stayflow.communication.application.service.VoiceAccessService
import com.diid.stayflow.communication.application.service.toActorInput
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.model.CommunicationActorKind
import com.diid.stayflow.communication.domain.model.PttDevice
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import com.diid.stayflow.communication.domain.port.outbound.PttDeviceRepository
import com.diid.stayflow.communication.domain.port.outbound.VoiceSessionRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.mockito.Mockito.doThrow
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class PttDeviceServiceTest {
    private val now = Instant.parse("2026-10-08T10:00:00Z")
    private val actor = CommunicationActor(CommunicationActorKind.STAFF, "staff", "hotel")
    private val channels = mock(ChannelRepository::class.java)
    private val sessions = mock(VoiceSessionRepository::class.java)
    private val devices = mock(PttDeviceRepository::class.java)
    private val authorization = mock(CommunicationAuthorization::class.java)
    private val access =
        VoiceAccessService(
            channels,
            sessions,
            ChannelAccessService(authorization, CommunicationTaskContext { _, _ -> null }),
            mock(CommunicationSubscription::class.java),
        )
    private val staff = mock(CommunicationStaff::class.java)
    private val transport = mock(PttPushTransport::class.java)
    private val work =
        object : CommunicationUnitOfWork {
            override fun <T> execute(block: () -> T) = block()

            override fun afterRollback(action: () -> Unit) {}
        }
    private val service =
        PttDeviceService(access, devices, staff, transport, work, Clock.fixed(now, ZoneOffset.UTC))

    private fun input(
        scope: String = "hotel",
        channel: String = "channel",
        uuid: String = PttDevice.uuid(scope, channel),
    ) = RegisterPttDeviceCommand(
        actor.toActorInput(),
        scope,
        channel,
        "device",
        uuid,
        "ab".repeat(32),
    )

    private fun available() {
        `when`(channels.findScoped("hotel", "channel", true))
            .thenReturn(
                Channel
                    .createInternal("channel", "hotel", "Radio", null, 0, "staff", now)
                    .openVoice(now),
            )
        `when`(transport.available()).thenReturn(true)
        `when`(staff.read("staff", "hotel"))
            .thenReturn(CommunicationStaffContext(now.minusSeconds(1), now.plusSeconds(3600), null))
    }

    @Test
    fun `registration is bounded by server work shift and preserves scope`() {
        available()
        val result = service.execute(input())
        assertEquals(now.plusSeconds(3600), result.expiresAt)
        val expected =
            PttDevice(
                "hotel",
                "channel",
                "staff",
                "device",
                PttDevice.uuid("hotel", "channel"),
                "ab".repeat(32),
                result.expiresAt,
                true,
                now,
            )
        verify(devices).save(expected)
        assertFalse(expected.toString().contains(expected.token))
    }

    @Test
    fun `foreign channel fails before device mutation`() {
        available()
        assertThrows(CommunicationFailure::class.java) { service.execute(input("other")) }
        verifyNoInteractions(devices, transport, staff)
    }

    @Test
    fun `permission revocation prevents token registration`() {
        available()
        doThrow(
            CommunicationFailure(
                "COMMUNICATION_FORBIDDEN",
                CommunicationFailureKind.FORBIDDEN,
                "denied",
            ),
        ).`when`(authorization)
            .requireCapability(actor, "hotel", "communication.voice.use", false)
        assertThrows(CommunicationFailure::class.java) { service.execute(input()) }
        verifyNoInteractions(devices)
    }

    @Test
    fun `expired or stopped work shift rejects registration`() {
        available()
        for (
        shift in
        listOf(
            CommunicationStaffContext(now.minusSeconds(1), now, null),
            CommunicationStaffContext(now.minusSeconds(1), now.plusSeconds(30), now),
        )
        ) {
            `when`(staff.read("staff", "hotel")).thenReturn(shift)
            assertThrows(CommunicationFailure::class.java) { service.execute(input()) }
        }
        verifyNoInteractions(devices)
    }

    @Test
    fun `native channel UUID cannot claim another hotel or channel`() {
        available()
        assertThrows(CommunicationFailure::class.java) {
            service.execute(input(uuid = PttDevice.uuid("other", "channel")))
        }
        verifyNoInteractions(devices)
    }

    @Test
    fun `revoke is constrained to authenticated staff and scope`() {
        available()
        service.execute(RevokePttDeviceCommand(actor.toActorInput(), "hotel", "channel", "device"))
        verify(devices).revoke("hotel", "staff", "device", now)
    }
}
