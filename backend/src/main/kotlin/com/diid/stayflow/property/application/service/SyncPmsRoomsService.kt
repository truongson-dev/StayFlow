package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.command.SyncPmsRoomsCommand
import com.diid.stayflow.property.application.port.inbound.SyncPmsRoomsUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.result.PmsSyncCounts
import com.diid.stayflow.property.domain.exception.conflict
import com.diid.stayflow.property.domain.exception.invalid
import com.diid.stayflow.property.domain.model.Floor
import com.diid.stayflow.property.domain.model.PmsCatalogCurrency
import com.diid.stayflow.property.domain.model.Room
import com.diid.stayflow.property.domain.model.RoomStatus
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository
import com.diid.stayflow.property.domain.port.outbound.FloorRepository
import com.diid.stayflow.property.domain.port.outbound.RoomRepository
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository
import com.diid.stayflow.property.domain.port.outbound.RoomTypeRepository
import com.diid.stayflow.property.domain.service.PmsCatalogPolicy
import java.time.Clock
import java.util.UUID

/**
 * Catalog import: creates and renames rooms, their types and floors. A new room takes the sent status, or DIRTY when
 * the PMS status is unknown, so it is not sold before the status sync reads it. An existing room keeps its status:
 * only the status sync ([ReconcilePmsRoomStatusesService]) changes statuses, finalizes checkouts and records occupancy.
 * Rooms come last in a catalog import, so a successful one stamps the hotel's catalog sync (when, and in which currency
 * the PMS showed its prices), the one value every device reads.
 */
class SyncPmsRoomsService(
    private val work: PropertyUnitOfWork,
    private val access: PmsSyncAccess,
    private val rooms: RoomRepository,
    private val types: RoomTypeRepository,
    private val floors: FloorRepository,
    private val statuses: RoomStatusRepository,
    private val policy: PmsCatalogPolicy,
    private val clock: Clock,
    private val writer: PmsCatalogWriter,
    private val capacity: com.diid.stayflow.property.application.port.outbound.PropertyCapacity,
    private val hotels: AccommodationRepository,
) : SyncPmsRoomsUseCase {
    override fun execute(input: SyncPmsRoomsCommand): PmsSyncCounts =
        work.execute {
            capacity.lock()
            val scope = input.scope
            val hotel = access.requireCatalog(scope)
            val currency = PmsCatalogCurrency.of(input.currency)
            policy.requireDistinct(input.items.map { it.name })
            policy.requireDistinct(input.items.map { it.code?.takeIf(String::isNotBlank) ?: it.name })
            val catalog = rooms.list(scope.accommodationId, null, 0, Int.MAX_VALUE).toMutableList()
            val typeCatalog = types.list(scope.accommodationId, null, 0, Int.MAX_VALUE)
            val floorCatalog = floors.list(scope.accommodationId, null, 0, Int.MAX_VALUE).toMutableList()
            val statusCatalog = statuses.list(scope.accommodationId, null, 0, RoomStatus.allowedCodes.size).toMutableList()
            if (input.items.isNotEmpty()) {
                RoomStatus.defaultLabels.forEach { (code, label) ->
                    if (statusCatalog.none { it.code == code }) {
                        statusCatalog +=
                            writer.save(
                                scope,
                                statuses,
                                RoomStatus.create(
                                    UUID.randomUUID().toString(),
                                    scope.accommodationId,
                                    code,
                                    label,
                                    null,
                                    statusCatalog.size,
                                    clock.instant(),
                                ),
                                creating = true,
                            )
                    }
                }
            }
            var created = 0
            var updated = 0
            var unchanged = 0
            input.items.forEach { item ->
                item.status?.let(policy::requireStatus)
                val matched = policy.match(catalog, item.code, item.name) { it.name }
                val before = matched?.let { rooms.find(scope.accommodationId, it.id, true) ?: conflict("Room disappeared") }
                val code = item.code?.trim()?.takeIf(String::isNotBlank) ?: before?.code ?: policy.key(item.name)
                val type =
                    policy.match(typeCatalog, item.type, item.type) { it.name }
                        ?: invalid(
                            "PMS room type is not configured: ${item.type}",
                            "PROPERTY_PMS_ROOM_TYPE_MISSING",
                            mapOf("type" to item.type),
                        )
                val floorLabel = item.floor?.trim()?.takeIf(String::isNotBlank) ?: "1"
                val floorName = if (floorLabel.toIntOrNull() != null) "Tầng $floorLabel" else floorLabel
                val floor =
                    policy.match(floorCatalog, floorLabel, floorName) { it.name } ?: run {
                        writer
                            .save(
                                scope,
                                floors,
                                Floor.create(
                                    UUID.randomUUID().toString(),
                                    scope.accommodationId,
                                    floorLabel,
                                    floorName,
                                    floorLabel.toIntOrNull() ?: 0,
                                    clock.instant(),
                                ),
                                creating = true,
                            ).also { floorCatalog += it }
                    }
                if (before == null) {
                    val statusCode = item.status ?: UNKNOWN_STATUS
                    val status =
                        statusCatalog.singleOrNull { it.code == statusCode }?.also {
                            if (!it.isActive) {
                                conflict(
                                    "PMS target status is inactive",
                                )
                            }
                        }
                            ?: invalid("PMS target status is not configured", "PROPERTY_PMS_STATUS_MISSING")
                    catalog +=
                        writer.save(
                            scope,
                            rooms,
                            Room.create(
                                UUID.randomUUID().toString(),
                                scope.accommodationId,
                                code,
                                policy.key(item.name),
                                type.id,
                                floor.id,
                                status.id,
                                clock.instant(),
                            ),
                            creating = true,
                        )
                    created++
                } else {
                    fun changed(at: java.time.Instant) =
                        before.changeDetails(code, policy.key(item.name), type.id, floor.id, before.roomStatusId, at)
                    if (changed(before.updatedAt) == before) {
                        unchanged++
                    } else {
                        writer.save(scope, rooms, changed(clock.instant()))
                        updated++
                    }
                }
            }
            if (created > 0) capacity.verify(scope.accommodationId)
            hotels.save(hotel.syncPmsCatalog(currency, clock.instant()))
            PmsSyncCounts(created, updated, unchanged)
        }

    private companion object {
        /** A room whose PMS status is unknown is not sold: it waits dirty for the status sync. */
        const val UNKNOWN_STATUS = "DIRTY"
    }
}
