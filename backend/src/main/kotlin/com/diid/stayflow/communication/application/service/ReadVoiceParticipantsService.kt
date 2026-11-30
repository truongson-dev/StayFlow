package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.port.inbound.ReadVoiceParticipantsUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationProfiles
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.query.VoiceParticipantsQuery
import com.diid.stayflow.communication.application.result.VoiceParticipantResult
import com.diid.stayflow.communication.application.result.VoiceParticipantsResult
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.port.outbound.VoiceSessionRepository
import java.time.Clock
import java.time.Duration

class ReadVoiceParticipantsService(
    private val sessions: VoiceSessionRepository,
    private val access: VoiceAccessService,
    private val profiles: CommunicationProfiles,
    private val channelAccess: ChannelAccessService,
    private val work: CommunicationUnitOfWork,
    private val boundary: CommunicationBoundary,
    private val clock: Clock,
    private val lease: Duration = Duration.ofSeconds(60),
) : ReadVoiceParticipantsUseCase {
    override fun execute(query: VoiceParticipantsQuery) =
        boundary.execute {
            work.execute read@{
                val channel = access.history(query.actor, query.accommodationId, query.channelId)
                if (!channel.active || !channel.voiceOpen) return@read VoiceParticipantsResult(emptyList())
                val now = clock.instant()
                val participants =
                    sessions
                        .activeInChannel(query.channelId)
                        .filterNot { it.expired(now, lease) }
                        .distinctBy { it.actor }
                        .sortedBy { it.actor.id }
                        .mapNotNull { session ->
                            val profile =
                                (
                                    session.ownerId?.let { profiles.readOwner(it) }
                                        ?: session.staffId?.let { profiles.read(query.accommodationId, it) }
                                )?.takeIf { it.active }
                                    ?: return@mapNotNull null
                            val allowed =
                                try {
                                    channelAccess.requireVoice(
                                        session.actor,
                                        channel,
                                    )
                                    true
                                } catch (failure: CommunicationFailure) {
                                    if (failure.kind !in
                                        setOf(
                                            CommunicationFailureKind.FORBIDDEN,
                                            CommunicationFailureKind.NOT_FOUND,
                                            CommunicationFailureKind.UNAUTHENTICATED,
                                        )
                                    ) {
                                        throw failure
                                    }
                                    false
                                }
                            if (allowed) VoiceParticipantResult(session.staffId, profile.name, session.ownerId) else null
                        }
                VoiceParticipantsResult(participants)
            }
        }
}
