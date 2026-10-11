package com.diid.stayflow.property.domain.service

import com.diid.stayflow.property.domain.exception.conflict
import com.diid.stayflow.property.domain.exception.missing
import com.diid.stayflow.property.domain.model.CatalogResource
import com.diid.stayflow.property.domain.model.Floor
import com.diid.stayflow.property.domain.model.Room
import com.diid.stayflow.property.domain.model.RoomStatus
import com.diid.stayflow.property.domain.model.RoomType
import com.diid.stayflow.property.domain.model.RoomWithdrawal

/** Rules consume snapshots supplied by the application; domain decisions never perform I/O. */
class CatalogPolicy {
    fun requireUpdatable(resource: CatalogResource) {
        if (!resource.isActive) conflict("Cannot update an inactive resource", "PROPERTY_RESOURCE_INACTIVE")
    }

    fun requireRoomReferences(
        room: Room,
        floor: Floor?,
        type: RoomType?,
        status: RoomStatus?,
    ) {
        val references = listOf(floor, type, status)
        if (references.any { it == null }) missing()
        if (floor?.id != room.floorId || type?.id != room.roomTypeId || status?.id != room.roomStatusId ||
            references.any { it?.accommodationId != room.accommodationId }
        ) {
            missing()
        }
        if (references.any { it?.isActive != true }) conflict("Room references must be active", "PROPERTY_REFERENCE_INACTIVE")
    }

    /**
     * Opera keeps housekeeping status (clean, dirty, out of order) apart from front-office occupancy; StayFlow holds both
     * in one status, so with StayFlow as the PMS its occupancy side follows the stays (CI-07): READY only on a room with
     * nobody in house, OCCUPIED only on one with a guest in house. DIRTY and MAINTENANCE stay free (B13).
     */
    fun requireStatusMatchesOccupancy(
        status: RoomStatus,
        inHouse: Boolean,
    ) {
        if (status.code == "READY" && inHouse) conflict("A room with a guest in house cannot be ready", "PROPERTY_ROOM_IN_HOUSE")
        if (status.code == "OCCUPIED" && !inHouse) {
            conflict("Only a room with a guest in house can be occupied", "PROPERTY_ROOM_NOT_IN_HOUSE")
        }
    }

    /** Reactivation is exposed for rooms only; a room comes back only onto references that are still live. */
    fun requireActivatable(resource: CatalogResource) {
        if (resource.isActive) conflict("Resource is already active", "PROPERTY_ALREADY_ACTIVE")
    }

    fun requireActivatable(
        room: Room,
        floor: Floor?,
        type: RoomType?,
        status: RoomStatus?,
    ) {
        requireActivatable(room as CatalogResource)
        requireRoomReferences(room, floor, type, status)
    }

    fun requireDeactivatable(
        resource: CatalogResource,
        activeRoomReference: Boolean,
        unexpiredReservation: Boolean,
        withdrawal: RoomWithdrawal? = null,
    ) {
        if (!resource.isActive) conflict("Resource has already been deactivated", "PROPERTY_ALREADY_INACTIVE")
        if (resource is Room && unexpiredReservation) conflict("Room has an unexpired reservation", "PROPERTY_ROOM_HAS_RESERVATION")
        if (resource is Room) requireWithdrawable(withdrawal)
        if (resource !is Room && activeRoomReference) conflict("Resource is referenced by an active room", "PROPERTY_RESOURCE_IN_USE")
    }

    /**
     * B13: a room leaves its type (deactivated or moved to another type) only when no live booking row holds it and
     * its type still has a room for every row sold from now on.
     */
    fun requireWithdrawable(withdrawal: RoomWithdrawal?) {
        if (withdrawal == null) return
        if (withdrawal.held) conflict("Room has an unexpired reservation", "PROPERTY_ROOM_HAS_RESERVATION")
        withdrawal.overflowAt?.let {
            conflict(
                "Room type would be sold beyond its rooms without this room",
                "PROPERTY_ROOM_TYPE_OVERBOOKED",
                mapOf("roomTypeId" to withdrawal.roomTypeId, "from" to it.toString()),
            )
        }
    }
}
