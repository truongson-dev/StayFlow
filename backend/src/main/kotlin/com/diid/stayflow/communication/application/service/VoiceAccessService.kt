package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.CommunicationActorInput
import com.diid.stayflow.communication.application.command.VoiceSessionCommand
import com.diid.stayflow.communication.application.port.outbound.CommunicationSubscription
import com.diid.stayflow.communication.application.result.VoiceSessionResult
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.model.VoiceSession
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import com.diid.stayflow.communication.domain.port.outbound.VoiceSessionRepository

class VoiceAccessService(
    private val channels: ChannelRepository,
    private val sessions: VoiceSessionRepository,
    private val access: ChannelAccessService,
    private val subscription: CommunicationSubscription,
) {
    fun channel(
        actor: CommunicationActorInput,
        scope: String,
        id: String,
    ): Channel {
        val channel = channels.findScoped(scope, id, true)
        communicationRequire(channel != null, CommunicationFailureKind.NOT_FOUND, "Channel not found")
        access.requireVoice(actor.toDomainActor(), channel!!)
        return channel
    }

    fun history(
        actor: CommunicationActorInput,
        scope: String,
        id: String,
    ): Channel {
        val channel = channels.findScoped(scope, id, false)
        communicationRequire(channel != null, CommunicationFailureKind.NOT_FOUND, "Channel not found")
        communicationRequire(
            actor.kind in setOf("STAFF", "OWNER") && channel!!.internal,
            CommunicationFailureKind.FORBIDDEN,
            "Voice history requires an owner or staff and an internal channel",
        )
        access.requireRead(actor.toDomainActor(), channel!!)
        // Voice history and presence belong to the voice feature: readers see them only while the plan includes voice.
        subscription.requireFeature(channel.accommodationId, "communication.voice.use")
        return channel
    }

    fun own(command: VoiceSessionCommand): VoiceSession {
        channel(command.actor, command.accommodationId, command.channelId)
        val session = sessions.find(command.sessionId)
        communicationRequire(
            session != null && session.channelId == command.channelId &&
                session.accommodationId == command.accommodationId && session.actor == command.actor.toDomainActor(),
            CommunicationFailureKind.NOT_FOUND,
            "Voice session not found",
        )
        return session!!
    }

    fun result(session: VoiceSession) =
        VoiceSessionResult(
            session.id,
            session.channelId,
            session.staffId,
            session.joinedAt,
            session.leftAt,
            session.lastSeenAt,
            session.ownerId,
        )
}
