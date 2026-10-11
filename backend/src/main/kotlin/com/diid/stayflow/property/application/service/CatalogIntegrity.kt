package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.outbound.PropertyReservations
import com.diid.stayflow.property.domain.model.CatalogKind
import com.diid.stayflow.property.domain.model.CatalogResource
import com.diid.stayflow.property.domain.model.Floor
import com.diid.stayflow.property.domain.model.Room
import com.diid.stayflow.property.domain.model.RoomStatus
import com.diid.stayflow.property.domain.model.RoomType
import com.diid.stayflow.property.domain.port.outbound.FloorRepository
import com.diid.stayflow.property.domain.port.outbound.RoomRepository
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository
import com.diid.stayflow.property.domain.port.outbound.RoomTypeRepository
import com.diid.stayflow.property.domain.service.CatalogPolicy
import java.time.Instant

/** Gathers local reference and reservation facts under the transaction's accommodation lock. */
class CatalogIntegrity(
    private val floors: FloorRepository,
    private val types: RoomTypeRepository,
    private val statuses: RoomStatusRepository,
    private val rooms: RoomRepository,
    private val reservations: PropertyReservations,
    private val policy: CatalogPolicy,
) {
    fun isDirty(room: Room): Boolean = statuses.find(room.accommodationId, room.roomStatusId)?.code == "DIRTY"

    fun validateReferences(resource: CatalogResource) {
        if (resource is Room) {
            policy.requireRoomReferences(
                resource,
                floors.find(resource.accommodationId, resource.floorId),
                types.find(resource.accommodationId, resource.roomTypeId),
                statuses.find(resource.accommodationId, resource.roomStatusId),
            )
        }
    }

    fun requireActivatable(resource: CatalogResource) {
        if (resource is Room) {
            policy.requireActivatable(
                resource,
                floors.find(resource.accommodationId, resource.floorId),
                types.find(resource.accommodationId, resource.roomTypeId),
                statuses.find(resource.accommodationId, resource.roomStatusId),
            )
        } else {
            policy.requireActivatable(resource)
        }
    }

    fun requireUnused(
        resource: CatalogResource,
        now: Instant,
    ) {
        val activeReference =
            when (resource) {
                is Floor -> rooms.hasActiveFloorReference(resource.accommodationId, resource.id)
                is RoomType -> rooms.hasActiveRoomTypeReference(resource.accommodationId, resource.id)
                is RoomStatus -> rooms.hasActiveRoomStatusReference(resource.accommodationId, resource.id)
                is Room -> false
            }
        val reserved = resource is Room && reservations.hasUnexpiredReservation(resource.id, now)
        val withdrawal = if (resource is Room && resource.isActive) reservations.withdrawal(resource.accommodationId, resource.id) else null
        policy.requireDeactivatable(resource, activeReference, reserved, withdrawal)
    }

    /** Booking's room and room-type locks before any row lock of a room write (B13); other kinds take none. */
    fun lockBookings(
        kind: CatalogKind,
        accommodationId: String,
        resourceId: String,
    ) {
        if (kind == CatalogKind.ROOM) reservations.lockRoom(accommodationId, resourceId)
    }

    /**
     * With StayFlow as the PMS a room's new status may not contradict its stays (CI-07); a PMS mirror owns occupancy
     * otherwise. Only a status that changes is checked, so other edits of a room keep working. Call before saving.
     */
    fun requireStatusMatchesOccupancy(
        native: Boolean,
        before: CatalogResource?,
        after: CatalogResource,
    ) {
        if (!native || after !is Room || (before is Room && before.roomStatusId == after.roomStatusId)) return
        val status = statuses.find(after.accommodationId, after.roomStatusId) ?: return
        if (status.code == "READY" || status.code == "OCCUPIED") {
            policy.requireStatusMatchesOccupancy(status, before != null && reservations.inHouse(after.accommodationId, after.id))
        }
    }

    /** A room moving to another type leaves the old one: same rule as deactivating it (B13). Call before saving. */
    fun requireRoomChange(
        before: CatalogResource,
        after: CatalogResource,
    ) {
        if (before is Room && after is Room && before.roomTypeId != after.roomTypeId) {
            policy.requireWithdrawable(reservations.withdrawal(before.accommodationId, before.id))
        }
    }
}
