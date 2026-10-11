package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.VoiceChannelCommand
import com.diid.stayflow.communication.application.port.inbound.CloseVoiceChannelUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationStaffActivity
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.CommunicationUpdates
import com.diid.stayflow.communication.domain.model.VoiceEndReason
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import com.diid.stayflow.communication.domain.port.outbound.VoiceSessionRepository
import java.time.Clock

class CloseVoiceChannelService(
    private val channels: ChannelRepository,
    private val sessions: VoiceSessionRepository,
    private val access: VoiceAccessService,
    private val work: CommunicationUnitOfWork,
    private val updates: CommunicationUpdates,
    private val boundary: CommunicationBoundary,
    private val clock: Clock,
    private val activity: CommunicationStaffActivity,
) : CloseVoiceChannelUseCase {
    override fun execute(command: VoiceChannelCommand) =
        boundary.execute {
            work.execute {
                val channel = access.channel(command.actor, command.accommodationId, command.channelId)
                val now = clock.instant()
                channels.save(channel.closeVoice(now))
                sessions.activeInChannel(channel.id).forEach { sessions.save(it.close(now, VoiceEndReason.VOICE_CLOSED)) }
                if (channel.voiceOpen) {
                    activity.append(command.actor.toDomainActor(), channel.accommodationId, "communication.voice.close", channel.id, now)
                    updates.changed(channel.accommodationId, channel.id)
                }
            }
        }
}
