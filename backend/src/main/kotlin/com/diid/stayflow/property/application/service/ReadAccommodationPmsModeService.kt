package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.result.AccommodationPmsModeResult
import com.diid.stayflow.property.domain.exception.missing
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository

class ReadAccommodationPmsModeService(
    private val work: PropertyUnitOfWork,
    private val repository: AccommodationRepository,
) : ReadAccommodationPmsModeUseCase {
    override fun execute(accommodationId: String): AccommodationPmsModeResult =
        work.execute {
            val a = repository.findSnapshot(accommodationId)?.takeIf { it.deletedAt == null } ?: missing()
            AccommodationPmsModeResult(a.id, a.ownerId, a.status, a.timeZone, a.pmsProfileId, a.native)
        }
}
