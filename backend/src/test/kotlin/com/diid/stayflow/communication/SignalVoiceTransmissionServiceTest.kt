package com.diid.stayflow.communication

import com.diid.stayflow.communication.application.command.SignalVoiceTransmissionCommand
import com.diid.stayflow.communication.application.port.outbound.CommunicationAuthorization
import com.diid.stayflow.communication.application.port.outbound.CommunicationProfiles
import com.diid.stayflow.communication.application.port.outbound.CommunicationSubscription
import com.diid.stayflow.communication.application.port.outbound.CommunicationTaskContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.PttPushTransport
import com.diid.stayflow.communication.application.port.outbound.PttSendResult
import com.diid.stayflow.communication.application.port.outbound.VoiceWakeCounter
import com.diid.stayflow.communication.application.service.ChannelAccessService
import com.diid.stayflow.communication.application.service.SignalVoiceTransmissionService
import com.diid.stayflow.communication.application.service.VoiceAccessService
import com.diid.stayflow.communication.application.service.toActorInput
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.model.CommunicationActorKind
import com.diid.stayflow.communication.domain.model.PttDevice
import com.diid.stayflow.communication.domain.model.VoiceSession
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import com.diid.stayflow.communication.domain.port.outbound.PttDeviceRepository
import com.diid.stayflow.communication.domain.port.outbound.VoiceSessionRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.anyString
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class SignalVoiceTransmissionServiceTest {
    private val now = Instant.parse("2026-10-08T10:00:00Z")
    private val speaker = CommunicationActor(CommunicationActorKind.STAFF, "speaker", "hotel")
    private val channels = mock(ChannelRepository::class.java)
    private val sessions = mock(VoiceSessionRepository::class.java)
    private val devices = mock(PttDeviceRepository::class.java)
    private var available = true
    private var results = emptyMap<String, PttSendResult>()
    private val transport =
        object : PttPushTransport {
            override fun available() = available

            override fun send(
                devices: List<PttDevice>,
                speakerName: String,
                participantIdentity: String,
                wakeId: String,
            ) = results
        }
    private val work =
        object : CommunicationUnitOfWork {
            override fun <T> execute(block: () -> T) = block()

            override fun afterRollback(action: () -> Unit) {}
        }
    private val wakes = ArrayList<Boolean>()
    private val access = ChannelAccessService(mock(CommunicationAuthorization::class.java), CommunicationTaskContext { _, _ -> null })
    private val voice = VoiceAccessService(channels, sessions, access, mock(CommunicationSubscription::class.java))
    private val service =
        SignalVoiceTransmissionService(
            voice,
            access,
            devices,
            CommunicationProfiles { _, _ -> null },
            transport,
            work,
            Clock.fixed(now, ZoneOffset.UTC),
            VoiceWakeCounter { wakes += it },
        )

    private fun device(staff: String) =
        PttDevice("hotel", "channel", staff, "phone", PttDevice.uuid("hotel", "channel"), "ab".repeat(32), now.plusSeconds(3600), true, now)

    private fun signal(transmitting: Boolean = true) =
        SignalVoiceTransmissionCommand(speaker.toActorInput(), "hotel", "channel", "session", transmitting)

    private fun arrange(vararg targets: PttDevice) {
        `when`(channels.findScoped("hotel", "channel", true))
            .thenReturn(Channel.createInternal("channel", "hotel", "Radio", null, 0, "speaker", now).openVoice(now))
        `when`(sessions.find("session"))
            .thenReturn(VoiceSession.join("session", "hotel", "channel", "speaker", now, "identity", now.plusSeconds(600)))
        `when`(devices.active("hotel", "channel", now)).thenReturn(targets.toList() + device("speaker"))
    }

    @Test fun `every device that was woken is counted as delivered or failed, the speaker's own is not woken`() {
        arrange(device("accepted"), device("refused"), device("silent"))
        results =
            mapOf(
                "accepted|phone" to PttSendResult(true),
                "refused|phone" to PttSendResult(false, permanentFailure = true),
            )
        `when`(devices.ready(anyString(), anyString(), anyString())).thenReturn(setOf("accepted|phone"))
        service.execute(signal())
        assertEquals(listOf(true, false, false), wakes)
    }

    @Test fun `ending a transmission or having no push transport wakes nobody and counts nothing`() {
        arrange(device("other"))
        service.execute(signal(transmitting = false))
        available = false
        service.execute(signal())
        assertEquals(emptyList<Boolean>(), wakes)
    }
}
