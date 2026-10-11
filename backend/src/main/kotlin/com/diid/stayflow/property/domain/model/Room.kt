package com.diid.stayflow.property.domain.model

import com.diid.stayflow.property.domain.exception.invalid
import java.time.Instant

class Room private constructor(
    override val id: String,
    override val accommodationId: String,
    override val code: String,
    val name: String?,
    val roomTypeId: String,
    val floorId: String,
    val roomStatusId: String,
    override val isActive: Boolean = true,
    override val createdAt: Instant,
    override val updatedAt: Instant,
    val statusGeneration: Long = 0,
) : CatalogResource {
    override val kind = CatalogKind.ROOM

    init {
        validateCatalog(id, accommodationId, code, name)
        if (statusGeneration < 0) invalid("Invalid room status generation")
        if (listOf(roomTypeId, floorId, roomStatusId).any(String::isBlank)) invalid("Room references must not be blank")
    }

    override fun deactivate(now: Instant): Room {
        requireActive(isActive)
        return copy(isActive = false, updatedAt = now)
    }

    override fun activate(now: Instant): Room {
        requireInactive(isActive)
        return copy(isActive = true, updatedAt = now)
    }

    fun occupy(
        current: RoomStatus,
        target: RoomStatus,
        now: Instant,
    ): Room? {
        if (!isActive || !current.isActive || !target.isActive) return null
        if (current.accommodationId != accommodationId || target.accommodationId != accommodationId) return null
        if (current.id != roomStatusId || current.code != "READY" || target.code != "OCCUPIED") return null
        return copy(roomStatusId = target.id, updatedAt = now)
    }

    fun checkout(
        target: RoomStatus,
        now: Instant,
    ): Room {
        if (!target.isActive || target.accommodationId != accommodationId ||
            target.code != "DIRTY"
        ) {
            invalid("Checkout requires an active scoped DIRTY status")
        }
        return if (roomStatusId == target.id) this else copy(roomStatusId = target.id, updatedAt = now)
    }

    /**
     * A reversed check-in (OPERA Cloud Reverse Check In) gives back a room the guest never used: OCCUPIED → READY. A
     * room someone set to another status since keeps it.
     */
    fun vacate(
        current: RoomStatus,
        target: RoomStatus,
        now: Instant,
    ): Room {
        if (!target.isActive || target.accommodationId != accommodationId || target.code != "READY") {
            invalid("Vacating requires an active scoped READY status")
        }
        if (current.id != roomStatusId || current.code != "OCCUPIED") return this
        return copy(roomStatusId = target.id, updatedAt = now)
    }

    /** A finished checkout cleaning readies a DIRTY room; a room someone set to another status keeps it. */
    fun clean(
        current: RoomStatus,
        target: RoomStatus,
        now: Instant,
    ): Room {
        if (!target.isActive || target.accommodationId != accommodationId || target.code != "READY") {
            invalid("Cleaning requires an active scoped READY status")
        }
        if (current.id != roomStatusId || current.code != "DIRTY") return this
        return copy(roomStatusId = target.id, updatedAt = now)
    }

    fun mirrorStatus(
        current: RoomStatus,
        target: RoomStatus,
        now: Instant,
    ): Room {
        requireActive(isActive)
        if (!current.isActive ||
            !target.isActive ||
            current.accommodationId != accommodationId ||
            target.accommodationId != accommodationId ||
            current.id != roomStatusId
        ) {
            invalid("PMS room status references must be active and scoped to this room")
        }
        return if (current.id == target.id) this else copy(roomStatusId = target.id, updatedAt = now)
    }

    fun changeDetails(
        code: String,
        name: String?,
        roomTypeId: String,
        floorId: String,
        roomStatusId: String,
        now: Instant,
    ): Room {
        requireActive(isActive)
        return copy(code = code, name = name, roomTypeId = roomTypeId, floorId = floorId, roomStatusId = roomStatusId, updatedAt = now)
    }

    private fun copy(
        code: String = this.code,
        name: String? = this.name,
        roomTypeId: String = this.roomTypeId,
        floorId: String = this.floorId,
        roomStatusId: String = this.roomStatusId,
        isActive: Boolean = this.isActive,
        updatedAt: Instant = this.updatedAt,
    ) = Room(
        id,
        accommodationId,
        code,
        name,
        roomTypeId,
        floorId,
        roomStatusId,
        isActive,
        createdAt,
        // Every operational transition advances the HTTP optimistic version, including automatic cleaning/check-in.
        if (roomStatusId == this.roomStatusId) updatedAt else maxOf(updatedAt, this.updatedAt.plusNanos(1000)),
        if (roomStatusId == this.roomStatusId) statusGeneration else Math.incrementExact(statusGeneration),
    )

    private fun state() =
        listOf(id, accommodationId, code, name, roomTypeId, floorId, roomStatusId, isActive, createdAt, updatedAt, statusGeneration)

    override fun equals(other: Any?) = this === other || (other is Room && state() == other.state())

    override fun hashCode() = state().hashCode()

    companion object {
        fun create(
            id: String,
            accommodationId: String,
            code: String,
            name: String?,
            roomTypeId: String,
            floorId: String,
            roomStatusId: String,
            now: Instant,
        ) = Room(id, accommodationId, code, name, roomTypeId, floorId, roomStatusId, true, now, now)

        internal fun rehydrate(
            id: String,
            accommodationId: String,
            code: String,
            name: String?,
            roomTypeId: String,
            floorId: String,
            roomStatusId: String,
            isActive: Boolean,
            createdAt: Instant,
            updatedAt: Instant,
            statusGeneration: Long = 0,
        ) = Room(id, accommodationId, code, name, roomTypeId, floorId, roomStatusId, isActive, createdAt, updatedAt, statusGeneration)
    }
}
