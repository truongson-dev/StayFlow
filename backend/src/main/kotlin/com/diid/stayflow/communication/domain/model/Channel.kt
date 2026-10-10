package com.diid.stayflow.communication.domain.model

import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import java.time.Instant

class Channel private constructor(
    val id: String,
    val accommodationId: String,
    val taskId: String?,
    val name: String,
    val description: String?,
    val sortOrder: Int,
    val active: Boolean,
    val voiceOpen: Boolean,
    val createdByStaffId: String?,
    val createdAt: Instant,
    val updatedAt: Instant,
    val checkoutReservationId: String? = null,
) {
    val internal get() = taskId == null && checkoutReservationId == null

    init {
        communicationRequire(
            taskId == null || checkoutReservationId == null,
            CommunicationFailureKind.INVALID_INPUT,
            "Channel cannot link both task and checkout",
        )
        communicationRequire(
            id.isNotBlank() && accommodationId.isNotBlank() && (checkoutReservationId == null || checkoutReservationId.isNotBlank()),
            CommunicationFailureKind.INVALID_INPUT,
            "Channel scope is required",
        )
        communicationRequire(
            name.isNotBlank() && name.length <= 200,
            CommunicationFailureKind.INVALID_INPUT,
            "Channel name must contain 1 to 200 characters",
        )
        communicationRequire(
            description == null || description.length <= 2000,
            CommunicationFailureKind.INVALID_INPUT,
            "Description is too long",
        )
        communicationRequire(
            !voiceOpen || (internal && active),
            CommunicationFailureKind.CONFLICT,
            "Voice requires an active internal channel",
        )
    }

    fun openVoice(now: Instant): Channel {
        communicationRequire(internal && active, CommunicationFailureKind.CONFLICT, "Voice requires an active internal channel")
        return Channel(
            id,
            accommodationId,
            taskId,
            name,
            description,
            sortOrder,
            active,
            true,
            createdByStaffId,
            createdAt,
            now,
            checkoutReservationId,
        )
    }

    fun closeVoice(now: Instant) =
        Channel(
            id,
            accommodationId,
            taskId,
            name,
            description,
            sortOrder,
            active,
            false,
            createdByStaffId,
            createdAt,
            now,
            checkoutReservationId,
        )

    fun archive(now: Instant) =
        Channel(
            id,
            accommodationId,
            taskId,
            name,
            description,
            sortOrder,
            false,
            false,
            createdByStaffId,
            createdAt,
            now,
            checkoutReservationId,
        )

    fun rename(
        name: String,
        description: String?,
        sortOrder: Int,
        now: Instant,
    ): Channel {
        communicationRequire(
            internal && active,
            CommunicationFailureKind.CONFLICT,
            "Only active internal channels can be updated",
            "COMMUNICATION_CHANNEL_NOT_EDITABLE",
        )
        return Channel(
            id,
            accommodationId,
            taskId,
            name.trim(),
            description,
            sortOrder,
            active,
            voiceOpen,
            createdByStaffId,
            createdAt,
            now,
            checkoutReservationId,
        )
    }

    override fun equals(other: Any?): Boolean =
        other is Channel &&
            id == other.id && accommodationId == other.accommodationId && taskId == other.taskId &&
            checkoutReservationId == other.checkoutReservationId &&
            name == other.name && description == other.description && sortOrder == other.sortOrder &&
            active == other.active && voiceOpen == other.voiceOpen && createdByStaffId == other.createdByStaffId &&
            createdAt == other.createdAt && updatedAt == other.updatedAt

    override fun hashCode(): Int =
        java.util.Objects.hash(
            id,
            accommodationId,
            taskId,
            name,
            description,
            sortOrder,
            active,
            voiceOpen,
            createdByStaffId,
            createdAt,
            updatedAt,
            checkoutReservationId,
        )

    companion object {
        /**
         * The channels every new hotel starts with (R7-android-25): front desk, housekeeping and the whole hotel, in that
         * order. They are ordinary internal channels, renamed or archived like any other.
         */
        fun defaults(
            accommodationId: String,
            now: Instant,
            id: () -> String,
        ): List<Channel> =
            listOf(
                "Lễ tân" to "Trao đổi ca giữa lễ tân và quản lý",
                "Buồng phòng" to "Phòng cần dọn, đồ dùng và sự cố trong phòng",
                "Toàn khách sạn" to "Thông báo chung của khách sạn",
            ).mapIndexed { index, (name, description) ->
                createInternal(id(), accommodationId, name, description, index + 1, null, now)
            }

        fun createInternal(
            id: String,
            accommodationId: String,
            name: String,
            description: String?,
            sortOrder: Int,
            createdByStaffId: String?,
            now: Instant,
        ): Channel = Channel(id, accommodationId, null, name.trim(), description, sortOrder, true, false, createdByStaffId, now, now)

        fun createTask(
            id: String,
            accommodationId: String,
            taskId: String,
            name: String,
            now: Instant,
        ): Channel = Channel(id, accommodationId, taskId, name.trim(), null, 0, true, false, null, now, now)

        fun createCheckout(
            id: String,
            accommodationId: String,
            reservationId: String,
            name: String,
            now: Instant,
        ): Channel = Channel(id, accommodationId, null, name.trim(), null, 0, true, false, null, now, now, reservationId)

        internal fun rehydrate(
            id: String,
            accommodationId: String,
            taskId: String?,
            name: String,
            description: String?,
            sortOrder: Int,
            active: Boolean,
            voiceOpen: Boolean,
            createdByStaffId: String?,
            createdAt: Instant,
            updatedAt: Instant,
            checkoutReservationId: String? = null,
        ): Channel =
            Channel(
                id,
                accommodationId,
                taskId,
                name,
                description,
                sortOrder,
                active,
                voiceOpen,
                createdByStaffId,
                createdAt,
                updatedAt,
                checkoutReservationId,
            )
    }
}
