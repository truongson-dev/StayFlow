package com.diid.stayflow.property.domain.port.outbound

import com.diid.stayflow.property.domain.model.Room
import com.diid.stayflow.property.domain.model.RoomCapacityHistory
import com.diid.stayflow.property.domain.model.RoomOutOfOrderPeriod
import java.time.Instant

interface RoomRepository : CatalogRepository<Room> {
    fun capacityHistory(scope: String): Map<String, RoomCapacityHistory> = emptyMap()

    fun findById(id: String): Room?

    fun findSnapshot(
        scope: String,
        id: String,
    ): Room? = find(scope, id)

    fun findSnapshotById(id: String): Room? = findById(id)

    fun hasActiveFloorReference(
        scope: String,
        id: String,
    ): Boolean

    fun hasActiveRoomTypeReference(
        scope: String,
        id: String,
    ): Boolean

    /** Out-of-order periods of the accommodation's rooms overlapping `[from, until)`, open ones included. */
    fun outOfOrderPeriods(
        scope: String,
        from: Instant,
        until: Instant,
    ): List<RoomOutOfOrderPeriod>

    fun hasActiveRoomStatusReference(
        scope: String,
        id: String,
    ): Boolean
}
