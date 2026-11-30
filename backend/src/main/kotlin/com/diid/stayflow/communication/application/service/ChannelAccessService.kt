package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.port.outbound.CommunicationAuthorization
import com.diid.stayflow.communication.application.port.outbound.CommunicationCheckoutContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationTaskContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationTenantAdministration
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.model.CommunicationActorKind
import com.diid.stayflow.communication.domain.service.ChannelAccessPolicy
import com.diid.stayflow.communication.domain.service.CheckoutChatAccess
import com.diid.stayflow.communication.domain.service.TaskChatAccess

class ChannelAccessService(
    private val authorization: CommunicationAuthorization,
    private val tasks: CommunicationTaskContext,
    private val policy: ChannelAccessPolicy = ChannelAccessPolicy(),
    private val checkouts: CommunicationCheckoutContext = CommunicationCheckoutContext { _, _ -> null },
    private val administration: CommunicationTenantAdministration = CommunicationTenantAdministration { _, _ -> false },
) {
    fun requireScope(
        actor: CommunicationActor,
        accommodationId: String,
    ) = authorization.validate(actor, accommodationId)

    private fun task(channel: Channel): TaskChatAccess? =
        channel.taskId
            ?.let { tasks.read(it, channel.accommodationId) }
            ?.let { TaskChatAccess(it.accommodationId, it.reservationId, it.assigneeStaffId, it.readOnly) }

    private fun checkout(channel: Channel): CheckoutChatAccess? =
        channel.checkoutReservationId?.let {
            checkouts.read(channel.id, channel.accommodationId)?.let {
                CheckoutChatAccess(it.accommodationId, it.reservationId, it.receptionistStaffId, it.readOnly)
            }
        }

    /** Effective availability comes from the owning request, without archiving the persisted channel on a read. */
    fun checkoutReadOnly(channel: Channel): Boolean = channel.checkoutReservationId != null && checkout(channel)?.readOnly != false

    /** Assigned private-chat recipient, even before joining the channel. */
    fun requestHolder(channel: Channel): String? =
        if (channel.checkoutReservationId != null) checkout(channel)?.receptionistStaffId else task(channel)?.assigneeStaffId

    /** Resolve the owning guest only while the private request remains writable and the stay remains authorized. */
    fun guestRecipient(channel: Channel): String? {
        if (channel.internal || !channel.active) return null
        val task = task(channel)
        val checkout = checkout(channel)
        val reservationId = checkout?.reservationId ?: task?.reservationId ?: return null
        val actor = CommunicationActor(CommunicationActorKind.GUEST, reservationId, channel.accommodationId)
        return try {
            authorization.validate(actor, channel.accommodationId)
            policy.requireWrite(actor, channel, task, checkout)
            reservationId
        } catch (failure: CommunicationFailure) {
            if (failure.kind in
                setOf(
                    CommunicationFailureKind.FORBIDDEN,
                    CommunicationFailureKind.UNAUTHENTICATED,
                    CommunicationFailureKind.NOT_FOUND,
                    CommunicationFailureKind.CONFLICT,
                )
            ) {
                null
            } else {
                throw failure
            }
        }
    }

    /**
     * Whether [actor] administers the hotel the private chat [channel] belongs to. Asked only after the actor's scope is
     * validated, and never for a guest or an internal channel, which no administrator rule widens.
     */
    private fun administers(
        actor: CommunicationActor,
        channel: Channel,
    ): Boolean =
        actor.kind != CommunicationActorKind.GUEST && !channel.internal && administration.isAdministrator(actor, channel.accommodationId)

    fun requireRead(
        actor: CommunicationActor,
        channel: Channel,
    ) {
        authorization.validate(actor, channel.accommodationId)
        policy.requireRead(actor, channel, task(channel), checkout(channel), administers(actor, channel))
        if (channel.internal) authorization.requireCapability(actor, channel.accommodationId, "communication.channel.read")
    }

    /**
     * Read access as a participant only: the guest, the request's assignee or the checkout's receptionist. The channel
     * directory uses this for task chats; open checkout chats use [requireRead] so the hotel's administrators can
     * discover them on Mobile without holding the checkout or receiving its pushes.
     */
    fun requireParticipant(
        actor: CommunicationActor,
        channel: Channel,
    ) {
        authorization.validate(actor, channel.accommodationId)
        policy.requireRead(actor, channel, task(channel), checkout(channel))
        if (channel.internal) authorization.requireCapability(actor, channel.accommodationId, "communication.channel.read")
    }

    fun requireWrite(
        actor: CommunicationActor,
        channel: Channel,
    ) {
        authorization.validate(actor, channel.accommodationId)
        policy.requireWrite(actor, channel, task(channel), checkout(channel), administers(actor, channel))
        if (channel.internal) authorization.requireCapability(actor, channel.accommodationId, "communication.channel.read")
        if (actor.kind ==
            CommunicationActorKind.STAFF
        ) {
            authorization.requireCapability(actor, channel.accommodationId, "communication.message.send")
        }
    }

    fun requireVoice(
        actor: CommunicationActor,
        channel: Channel,
    ) {
        authorization.validate(actor, channel.accommodationId)
        policy.requireVoice(actor, channel)
        authorization.requireCapability(actor, channel.accommodationId, "communication.voice.use")
    }
}
