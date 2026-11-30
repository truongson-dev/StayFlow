package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.port.inbound.ReadVoiceHistoryUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.query.VoiceHistoryQuery
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.port.outbound.VoiceSessionRepository

class ReadVoiceHistoryService(
    private val sessions: VoiceSessionRepository,
    private val access: VoiceAccessService,
    private val work: CommunicationUnitOfWork,
    private val boundary: CommunicationBoundary,
) : ReadVoiceHistoryUseCase {
    override fun execute(query: VoiceHistoryQuery) =
        boundary.execute {
            work.execute {
                access.history(query.actor, query.accommodationId, query.channelId)
                communicationRequire(query.limit in 1..100, CommunicationFailureKind.INVALID_INPUT, "Limit must be between 1 and 100")
                sessions.history(query.channelId, query.before, query.limit).map(access::result)
            }
        }
}
