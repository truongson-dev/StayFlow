package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.VoiceChannelCommand
import com.diid.stayflow.communication.application.port.inbound.OpenVoiceChannelUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationStaffActivity
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.CommunicationUpdates
import com.diid.stayflow.communication.application.port.outbound.VoiceMedia
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import java.time.Clock

class OpenVoiceChannelService(
    private val channels: ChannelRepository,
    private val access: VoiceAccessService,
    private val work: CommunicationUnitOfWork,
    private val media: VoiceMedia,
    private val updates: CommunicationUpdates,
    private val boundary: CommunicationBoundary,
    private val clock: Clock,
    private val activity: CommunicationStaffActivity,
) : OpenVoiceChannelUseCase {
    override fun execute(command: VoiceChannelCommand) =
        boundary.execute {
            work.execute {
                val channel = access.channel(command.actor, command.accommodationId, command.channelId)
                media.requireAvailable()
                if (!channel.voiceOpen) {
                    val now = clock.instant()
                    channels.save(channel.openVoice(now))
                    activity.append(command.actor.toDomainActor(), channel.accommodationId, "communication.voice.open", channel.id, now)
                    updates.changed(channel.accommodationId, channel.id)
                }
            }
        }
}
