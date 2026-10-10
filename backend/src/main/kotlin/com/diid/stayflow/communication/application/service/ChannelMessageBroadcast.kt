package com.diid.stayflow.communication.application.service
import com.diid.stayflow.communication.application.port.outbound.ChannelMessageNotifications
import com.diid.stayflow.communication.application.port.outbound.CommunicationGuestMessageAlerts
import com.diid.stayflow.communication.application.port.outbound.CommunicationProfiles
import com.diid.stayflow.communication.application.port.outbound.GuestChannelMessageNotifications
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.model.CommunicationActorKind
import com.diid.stayflow.communication.domain.model.Message
import com.diid.stayflow.communication.domain.port.outbound.ChannelMembershipRepository
import com.diid.stayflow.communication.domain.service.ChannelMembershipPolicy

class ChannelMessageBroadcast(
    private val memberships: ChannelMembershipRepository,
    private val access: ChannelAccessService,
    private val notifications: ChannelMessageNotifications,
    private val profiles: CommunicationProfiles,
    private val alerts: CommunicationGuestMessageAlerts,
    private val policy: ChannelMembershipPolicy = ChannelMembershipPolicy(),
    private val guestNotifications: GuestChannelMessageNotifications = GuestChannelMessageNotifications { _, _, _, _ -> },
) {
    /**
     * The members who may still read the channel hear of the message. A guest request's chat also reaches its holder,
     * joined or not; while nobody holds the request, the guest's message goes to its dispatchers instead (REQ-04).
     */
    fun sent(
        channel: Channel,
        message: Message,
    ) {
        // The hotel side answers the guest: its staff and, as an administrator, its Owner.
        if (message.senderReservationId == null && message.accommodationId == channel.accommodationId && message.channelId == channel.id) {
            access.guestRecipient(channel)?.let { reservationId ->
                guestNotifications.enqueue(channel.accommodationId, reservationId, channel.id, message.id)
            }
        }
        val holder = access.requestHolder(channel)
        if (channel.taskId != null && holder == null && message.senderReservationId != null) {
            alerts.unanswered(channel.accommodationId, channel.taskId, message.id, preview(message.body ?: attachmentPreview(message), 800))
        }
        val recipients =
            policy
                .recipients(memberships.members(channel.accommodationId, channel.id) + listOfNotNull(holder), message.senderStaffId)
                .filterTo(linkedSetOf()) { staffId ->
                    try {
                        access.requireRead(CommunicationActor(CommunicationActorKind.STAFF, staffId, channel.accommodationId), channel)
                        true
                    } catch (failure: CommunicationFailure) {
                        if (failure.kind in
                            setOf(
                                CommunicationFailureKind.FORBIDDEN,
                                CommunicationFailureKind.UNAUTHENTICATED,
                                CommunicationFailureKind.NOT_FOUND,
                            )
                        ) {
                            false
                        } else {
                            throw failure
                        }
                    }
                }
        if (recipients.isEmpty()) return
        val staffName = profiles.senderName(message)
        val sender =
            staffName ?: if (message.senderOwnerId != null) {
                "Owner"
            } else if (message.senderStaffId != null) {
                "Staff"
            } else {
                "Guest"
            }
        notifications.enqueue(
            channel.accommodationId,
            channel.id,
            message.id,
            preview(sender, 150),
            preview(message.body ?: attachmentPreview(message), 800),
            recipients,
            params(message, staffName),
        )
    }

    /** Push and inbox localize the sender label and attachment summary; names and message text stay as written. */
    private fun params(
        message: Message,
        staffName: String?,
    ): Map<String, Any> =
        buildMap {
            put(
                "senderKind",
                if (message.senderOwnerId != null) {
                    "OWNER"
                } else if (message.senderStaffId == null) {
                    "GUEST"
                } else {
                    "STAFF"
                },
            )
            staffName?.let { put("senderName", preview(it, 150)) }
            val body = message.body
            if (body != null) {
                put("text", preview(body, 800))
            } else {
                put("attachmentCount", message.attachments.size)
                if (message.attachments.size == 1) put("attachmentKind", attachmentKind(message.attachments.single().mediaType))
            }
        }

    private fun attachmentKind(mediaType: String) =
        when {
            mediaType.startsWith("image/") -> "IMAGE"
            mediaType.startsWith("video/") -> "VIDEO"
            else -> "FILE"
        }

    private fun attachmentPreview(message: Message): String {
        if (message.attachments.size > 1) return "Sent ${message.attachments.size} attachments"
        return when {
            message.attachments
                .singleOrNull()
                ?.mediaType
                ?.startsWith("image/") == true -> "Sent an image"

            message.attachments
                .singleOrNull()
                ?.mediaType
                ?.startsWith("video/") == true -> "Sent a video"

            else -> "Sent an attachment"
        }
    }

    private fun preview(
        value: String,
        limit: Int,
    ): String {
        val out = StringBuilder()
        var bytes = 0
        for (point in value.codePoints().toArray()) {
            val text = String(Character.toChars(point))
            val size = text.toByteArray(Charsets.UTF_8).size
            if (bytes + size > limit) break
            out.append(text)
            bytes += size
        }
        return out.toString()
    }
}
