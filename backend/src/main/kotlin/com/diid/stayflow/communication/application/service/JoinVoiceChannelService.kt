package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.VoiceChannelCommand
import com.diid.stayflow.communication.application.port.inbound.JoinVoiceChannelUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationStaff
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.CommunicationUpdates
import com.diid.stayflow.communication.application.port.outbound.PttPushTransport
import com.diid.stayflow.communication.application.port.outbound.VoiceJoinRejections
import com.diid.stayflow.communication.application.port.outbound.VoiceMedia
import com.diid.stayflow.communication.application.result.CommunicationOperationException
import com.diid.stayflow.communication.application.result.VoiceJoinResult
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.model.VoiceEndReason
import com.diid.stayflow.communication.domain.model.VoiceSession
import com.diid.stayflow.communication.domain.port.outbound.ChannelMembershipRepository
import com.diid.stayflow.communication.domain.port.outbound.VoiceSessionRepository
import java.time.Clock
import java.time.Duration
import java.util.UUID

class JoinVoiceChannelService(
    private val sessions: VoiceSessionRepository,
    private val access: VoiceAccessService,
    private val work: CommunicationUnitOfWork,
    private val media: VoiceMedia,
    private val updates: CommunicationUpdates,
    private val boundary: CommunicationBoundary,
    private val clock: Clock,
    private val memberships: ChannelMembershipRepository,
    private val rejections: VoiceJoinRejections,
    private val lease: Duration = Duration.ofSeconds(60),
    private val tokenTtl: Duration = Duration.ofSeconds(120),
    private val ptt: PttPushTransport? = null,
    private val staff: CommunicationStaff? = null,
) : JoinVoiceChannelUseCase {
    override fun execute(command: VoiceChannelCommand): VoiceJoinResult =
        try {
            join(command)
        } catch (failure: CommunicationOperationException) {
            rejections.report(command.channelId, command.actor.kind, failure.code)
            throw failure
        }

    private fun join(command: VoiceChannelCommand): VoiceJoinResult =
        boundary.execute {
            work.execute {
                val channel = access.channel(command.actor, command.accommodationId, command.channelId)
                communicationRequire(channel.voiceOpen, CommunicationFailureKind.CONFLICT, "Voice is closed", "COMMUNICATION_VOICE_CLOSED")
                val now = clock.instant()
                val owner = command.actor.kind == "OWNER"
                val current =
                    if (owner) {
                        sessions.activeOwner(
                            channel.id,
                            command.actor.id,
                        )
                    } else {
                        sessions.active(channel.id, command.actor.id)
                    }
                if (current != null && current.expired(now, lease)) {
                    sessions.save(current.close(now, VoiceEndReason.LEASE_EXPIRED))
                }
                val existing = current?.takeUnless { it.expired(now, lease) }
                val id = existing?.id ?: UUID.randomUUID().toString()
                val session =
                    existing?.renewJoin(now, lease, tokenTtl) ?: VoiceSession.join(
                        id,
                        channel.accommodationId,
                        channel.id,
                        command.actor.id.takeUnless { owner },
                        now,
                        id,
                        now.plus(tokenTtl),
                        ownerId = command.actor.id.takeIf { owner },
                    )
                val credentials = media.issue(session)
                sessions.save(session)
                // Membership enrolls Staff push notifications; voice authorization does not require that enrollment.
                if (!owner) memberships.join(channel.accommodationId, channel.id, command.actor.id, now)
                updates.changed(channel.accommodationId, channel.id)
                val pttExpiry =
                    if (!owner && ptt?.available() == true) {
                        staff
                            ?.read(command.actor.id, command.accommodationId)
                            ?.takeIf { it.endedAt == null && it.startedAt <= now && it.expectedEndAt > now }
                            ?.expectedEndAt
                    } else {
                        null
                    }
                VoiceJoinResult(
                    access.result(session),
                    credentials.serverUrl,
                    credentials.roomName,
                    credentials.identity,
                    credentials.accessToken,
                    credentials.expiresAt,
                    maxOf(1, lease.seconds / 3),
                    lease.seconds,
                    pttExpiry != null,
                    pttExpiry,
                )
            }
        }
}
