package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.command.SyncPmsHotelCommand
import com.diid.stayflow.property.application.port.inbound.SyncPmsHotelUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyStaffActivity
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.result.PmsSyncCounts
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository
import java.time.Clock

class SyncPmsHotelService(
    private val work: PropertyUnitOfWork,
    private val access: PmsSyncAccess,
    private val hotels: AccommodationRepository,
    private val clock: Clock,
    private val activity: PropertyStaffActivity,
) : SyncPmsHotelUseCase {
    override fun execute(input: SyncPmsHotelCommand): PmsSyncCounts =
        work.execute {
            val before = access.requireCatalog(input.scope)

            fun changed(at: java.time.Instant) =
                before.changeDetails(
                    input.name?.trim() ?: before.name,
                    input.code?.trim()?.takeIf(String::isNotBlank) ?: before.code,
                    input.type ?: before.type,
                    input.address ?: before.address,
                    input.hotline ?: before.hotline,
                    input.email ?: before.email,
                    at,
                )
            if (changed(before.updatedAt) == before) {
                PmsSyncCounts(unchanged = 1)
            } else {
                val saved = hotels.save(changed(clock.instant()))
                activity.append(
                    input.scope.actor,
                    input.scope.accommodationId,
                    "property.accommodation.update",
                    "ACCOMMODATION",
                    saved.id,
                    saved.updatedAt,
                    accommodationAuditDetails(before, saved) + mapOf("source" to "PMS"),
                )
                PmsSyncCounts(updated = 1)
            }
        }
}
