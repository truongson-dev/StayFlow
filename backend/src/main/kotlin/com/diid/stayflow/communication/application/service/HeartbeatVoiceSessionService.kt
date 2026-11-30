package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.VoiceSessionCommand
import com.diid.stayflow.communication.application.port.inbound.HeartbeatVoiceSessionUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.port.outbound.VoiceSessionRepository
import java.time.Clock
import java.time.Duration

class HeartbeatVoiceSessionService(
    private val sessions: VoiceSessionRepository,
    private val access: VoiceAccessService,
    private val work: CommunicationUnitOfWork,
    private val boundary: CommunicationBoundary,
    private val clock: Clock,
    private val lease: Duration = Duration.ofSeconds(60),
) : HeartbeatVoiceSessionUseCase {
    override fun execute(command: VoiceSessionCommand) =
        boundary.execute {
            work.execute {
                val channel = access.channel(command.actor, command.accommodationId, command.channelId)
                communicationRequire(channel.voiceOpen, CommunicationFailureKind.CONFLICT, "Voice is closed", "COMMUNICATION_VOICE_CLOSED")
                access.result(sessions.save(access.own(command).heartbeat(clock.instant(), lease)))
            }
        }
}
