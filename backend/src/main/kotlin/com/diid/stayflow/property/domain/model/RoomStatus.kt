package com.diid.stayflow.property.domain.model

import com.diid.stayflow.property.domain.exception.invalid
import java.time.Instant

class RoomStatus private constructor(
    override val id: String,
    override val accommodationId: String,
    override val code: String,
    val name: String,
    val description: String?,
    val sortOrder: Int,
    override val isActive: Boolean = true,
    override val createdAt: Instant,
    override val updatedAt: Instant,
) : CatalogResource {
    override val kind = CatalogKind.ROOM_STATUS

    init {
        validateCatalog(id, accommodationId, code, name)
        if (code !in allowedCodes) invalid("Room status code must be READY, OCCUPIED, DIRTY or MAINTENANCE")
    }

    override fun deactivate(now: Instant): RoomStatus {
        requireActive(isActive)
        return copy(isActive = false, updatedAt = now)
    }

    override fun activate(now: Instant): RoomStatus {
        requireInactive(isActive)
        return copy(isActive = true, updatedAt = now)
    }

    fun changeDetails(
        code: String,
        name: String,
        description: String?,
        sortOrder: Int,
        now: Instant,
    ): RoomStatus {
        requireActive(isActive)
        return copy(code = code, name = name, description = description, sortOrder = sortOrder, updatedAt = now)
    }

    private fun copy(
        code: String = this.code,
        name: String = this.name,
        description: String? = this.description,
        sortOrder: Int = this.sortOrder,
        isActive: Boolean = this.isActive,
        updatedAt: Instant = this.updatedAt,
    ) = RoomStatus(id, accommodationId, code, name, description, sortOrder, isActive, createdAt, updatedAt)

    private fun state() = listOf(id, accommodationId, code, name, description, sortOrder, isActive, createdAt, updatedAt)

    override fun equals(other: Any?) = this === other || (other is RoomStatus && state() == other.state())

    override fun hashCode() = state().hashCode()

    companion object {
        val defaultLabels =
            mapOf(
                "READY" to "Sẵn sàng",
                "OCCUPIED" to "Đang ở",
                "DIRTY" to "Chưa dọn",
                "MAINTENANCE" to "Bảo trì",
            )
        val allowedCodes = defaultLabels.keys

        fun defaults(
            accommodationId: String,
            now: Instant,
            nextId: () -> String,
        ): List<RoomStatus> =
            defaultLabels.entries.mapIndexed { order, (code, name) ->
                create(nextId(), accommodationId, code, name, null, order, now)
            }

        fun create(
            id: String,
            accommodationId: String,
            code: String,
            name: String,
            description: String?,
            sortOrder: Int,
            now: Instant,
        ) = RoomStatus(id, accommodationId, code, name, description, sortOrder, true, now, now)

        internal fun rehydrate(
            id: String,
            accommodationId: String,
            code: String,
            name: String,
            description: String?,
            sortOrder: Int,
            isActive: Boolean,
            createdAt: Instant,
            updatedAt: Instant,
        ) = RoomStatus(id, accommodationId, code, name, description, sortOrder, isActive, createdAt, updatedAt)
    }
}
