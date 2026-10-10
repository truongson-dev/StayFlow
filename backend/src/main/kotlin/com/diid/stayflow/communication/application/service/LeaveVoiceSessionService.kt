package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.LeaveVoiceSessionCommand
import com.diid.stayflow.communication.application.port.inbound.LeaveVoiceSessionUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.CommunicationUpdates
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.model.VoiceEndReason
import com.diid.stayflow.communication.domain.port.outbound.VoiceSessionRepository
import java.time.Clock

class LeaveVoiceSessionService(
    private val sessions: VoiceSessionRepository,
    private val access: VoiceAccessService,
    private val work: CommunicationUnitOfWork,
    private val updates: CommunicationUpdates,
    private val boundary: CommunicationBoundary,
    private val clock: Clock,
) : LeaveVoiceSessionUseCase {
    override fun execute(command: LeaveVoiceSessionCommand) =
        boundary.execute {
            work.execute {
                val reason =
                    VoiceEndReason.reportedBy(command.reason) ?: throw CommunicationFailure(
                        "COMMUNICATION_INVALID_INPUT",
                        CommunicationFailureKind.INVALID_INPUT,
                        "Voice end reason is not reportable",
                        mapOf("field" to "reason"),
                    )
                val session = access.own(command.session)
                val saved = sessions.save(session.close(clock.instant(), reason))
                updates.changed(session.accommodationId, session.channelId)
                access.result(saved)
            }
        }
}
