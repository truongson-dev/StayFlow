package com.diid.stayflow.communication.domain.service

import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.model.CommunicationActorKind

data class TaskChatAccess(
    val accommodationId: String,
    val reservationId: String?,
    val assigneeStaffId: String?,
    val readOnly: Boolean,
)

data class CheckoutChatAccess(
    val accommodationId: String,
    val reservationId: String,
    val receptionistStaffId: String,
    val readOnly: Boolean,
)

/**
 * Who may open a guest's private chat. Its participants always can: the guest, the request's assignee and the
 * checkout's receptionist. The hotel's own administrators (its Owner and its managers) can too, for every such chat of
 * that hotel; [administrator] is that fact, established for this hotel by the caller, and defaults to false so a missing
 * answer never widens access.
 */
class ChannelAccessPolicy {
    fun requireRead(
        actor: CommunicationActor,
        channel: Channel,
        task: TaskChatAccess?,
        checkout: CheckoutChatAccess? = null,
        administrator: Boolean = false,
    ) {
        if (channel.checkoutReservationId != null) {
            communicationRequire(
                checkout != null && checkout.accommodationId == channel.accommodationId &&
                    checkout.reservationId == channel.checkoutReservationId &&
                    when (actor.kind) {
                        CommunicationActorKind.GUEST -> checkout.reservationId == actor.id
                        CommunicationActorKind.STAFF -> administrator || checkout.receptionistStaffId == actor.id
                        CommunicationActorKind.OWNER -> administrator
                    },
                CommunicationFailureKind.FORBIDDEN,
                "Only the guest, the responsible receptionist and the hotel's administrators can access checkout chat",
            )
        } else if (channel.internal) {
            communicationRequire(
                actor.kind != CommunicationActorKind.GUEST,
                CommunicationFailureKind.FORBIDDEN,
                "Internal channels require a staff identity",
            )
        } else {
            communicationRequire(
                task != null && task.accommodationId == channel.accommodationId &&
                    when (actor.kind) {
                        CommunicationActorKind.GUEST -> task.reservationId == actor.id
                        CommunicationActorKind.STAFF -> administrator || task.assigneeStaffId == actor.id
                        CommunicationActorKind.OWNER -> administrator
                    },
                CommunicationFailureKind.FORBIDDEN,
                "Only the guest, the assigned staff and the hotel's administrators can access task chat",
            )
        }
    }

    fun requireWrite(
        actor: CommunicationActor,
        channel: Channel,
        task: TaskChatAccess?,
        checkout: CheckoutChatAccess? = null,
        administrator: Boolean = false,
    ) {
        requireRead(actor, channel, task, checkout, administrator)
        communicationRequire(
            channel.active && (channel.taskId == null || task?.readOnly == false) &&
                (channel.checkoutReservationId == null || checkout?.readOnly == false),
            CommunicationFailureKind.CONFLICT,
            "Channel is read only",
            "COMMUNICATION_CHANNEL_READ_ONLY",
        )
    }

    fun requireVoice(
        actor: CommunicationActor,
        channel: Channel,
    ) {
        communicationRequire(
            actor.kind != CommunicationActorKind.GUEST && channel.internal && channel.active,
            CommunicationFailureKind.FORBIDDEN,
            "Voice requires an owner or staff and an active internal channel",
        )
    }
}
