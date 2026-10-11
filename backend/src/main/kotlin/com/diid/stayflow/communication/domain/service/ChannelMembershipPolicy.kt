package com.diid.stayflow.communication.domain.service
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.model.CommunicationActorKind

class ChannelMembershipPolicy {
    fun requireStaff(
        actor: CommunicationActor,
        accommodationId: String,
    ) {
        communicationRequire(
            actor.kind == CommunicationActorKind.STAFF,
            CommunicationFailureKind.FORBIDDEN,
            "Channel membership requires staff",
        )
        communicationRequire(
            actor.accommodationId == accommodationId,
            CommunicationFailureKind.NOT_FOUND,
            "Channel was not found",
        )
    }

    fun requireJoinable(channel: Channel) =
        communicationRequire(
            channel.active,
            CommunicationFailureKind.CONFLICT,
            "An archived channel cannot be joined",
            "COMMUNICATION_CHANNEL_ARCHIVED",
        )

    fun recipients(
        members: Set<String>,
        senderStaffId: String?,
    ): Set<String> = members.filterTo(linkedSetOf()) { it != senderStaffId }
}
