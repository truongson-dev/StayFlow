package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.command.ReconcilePmsRoomStatusesCommand
import com.diid.stayflow.property.application.port.inbound.ReconcilePmsRoomStatusesUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyCapability
import com.diid.stayflow.property.application.port.outbound.PropertyPmsCheckout
import com.diid.stayflow.property.application.port.outbound.PropertyPmsOccupancy
import com.diid.stayflow.property.application.port.outbound.PropertyPmsStayIdentity
import com.diid.stayflow.property.application.port.outbound.PropertyPmsStays
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.result.PmsReconcileResult
import com.diid.stayflow.property.application.result.PmsRoomStatusChange
import com.diid.stayflow.property.domain.exception.conflict
import com.diid.stayflow.property.domain.model.RoomStatus
import com.diid.stayflow.property.domain.port.outbound.RoomRepository
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository
import com.diid.stayflow.property.domain.service.PmsCatalogPolicy
import java.time.Clock

class ReconcilePmsRoomStatusesService(
    private val work: PropertyUnitOfWork,
    private val access: PmsSyncAccess,
    private val rooms: RoomRepository,
    private val statuses: RoomStatusRepository,
    private val policy: PmsCatalogPolicy,
    private val clock: Clock,
    private val writer: PmsCatalogWriter,
    private val checkout: PropertyPmsCheckout,
    private val occupancy: PropertyPmsOccupancy,
    private val stays: PropertyPmsStays,
) : ReconcilePmsRoomStatusesUseCase {
    override fun execute(input: ReconcilePmsRoomStatusesCommand): PmsReconcileResult =
        work.execute {
            val scope = input.scope
            access.require(scope, PropertyCapability.PMS_SYNC_REALTIME)
            policy.requireDistinct(input.items.map { it.roomName })
            val catalog = rooms.list(scope.accommodationId, true, 0, Int.MAX_VALUE)
            val statusCatalog = statuses.list(scope.accommodationId, true, 0, RoomStatus.allowedCodes.size)
            val changed = mutableListOf<PmsRoomStatusChange>()
            val unmatched = mutableListOf<String>()
            var unchanged = 0
            input.items.forEach { item ->
                policy.requireStatus(item.status)
                val room = policy.match(catalog, null, item.roomName) { it.name }
                if (room == null) {
                    unmatched += item.roomName
                    return@forEach
                }
                val locked = rooms.find(scope.accommodationId, room.id, true) ?: conflict("Room disappeared")
                val current = statusCatalog.singleOrNull { it.id == locked.roomStatusId } ?: conflict("Room status is inactive or missing")
                val target = statusCatalog.singleOrNull { it.code == item.status } ?: conflict("Target room status is not configured")
                if (current.id == target.id) {
                    unchanged++
                } else {
                    writer.save(scope, rooms, locked.mirrorStatus(current, target, clock.instant()))
                    changed += PmsRoomStatusChange(item.roomName, current.code, target.code)
                }
                val identity = item.stay?.let { PropertyPmsStayIdentity(it.accountId, it.bookingId, it.roomStayId) }
                val tracked = stays.observe(scope.accommodationId, locked.id, target.code == "OCCUPIED", target.code == "DIRTY", identity)
                if (!tracked && current.code == "OCCUPIED" && target.code == "DIRTY") checkout.finalize(scope.accommodationId, locked.id)
                if (target.code == "OCCUPIED") occupancy.record(scope.accommodationId, locked.id)
            }
            PmsReconcileResult(changed, unchanged, unmatched)
        }
}
