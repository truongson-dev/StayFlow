package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.command.UpdateAccommodationCommand
import com.diid.stayflow.property.application.port.inbound.UpdateAccommodationUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyCapability
import com.diid.stayflow.property.application.port.outbound.PropertyStaffActivity
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.result.AccommodationResult
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository
import java.time.Clock
import java.util.UUID

class UpdateAccommodationService(
    private val work: PropertyUnitOfWork,
    private val access: PropertyAccess,
    private val repository: AccommodationRepository,
    private val clock: Clock,
    private val activity: PropertyStaffActivity,
) : UpdateAccommodationUseCase {
    override fun execute(input: UpdateAccommodationCommand): AccommodationResult =
        work
            .execute {
                val a = access.require(input.actor, input.accommodationId, PropertyCapability.ACCOMMODATION_UPDATE, true)
                val d = input.details
                val changed =
                    a.changeDetails(
                        d.name,
                        d.code,
                        d.type,
                        d.address,
                        d.hotline,
                        d.email,
                        clock.instant(),
                        d.timeZone ?: a.timeZone,
                    )
                repository.save(changed).also {
                    activity.append(
                        input.actor,
                        input.accommodationId,
                        "property.accommodation.update",
                        "ACCOMMODATION",
                        it.id,
                        it.updatedAt,
                        accommodationAuditDetails(a, it),
                    )
                }
            }.toResult()
}
