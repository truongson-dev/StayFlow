package com.diid.stayflow.property.application.service
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.result.AccommodationContextResult
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository

class ReadAccommodationContextService(
    private val work: PropertyUnitOfWork,
    private val repository: AccommodationRepository,
) : ReadAccommodationContextUseCase {
    override fun execute(
        accommodationId: String,
        lock: Boolean,
    ): AccommodationContextResult? =
        work.execute {
            (if (lock) repository.find(accommodationId, true) else repository.findSnapshot(accommodationId))?.let {
                AccommodationContextResult(
                    it.id,
                    it.ownerId,
                    it.name,
                    it.status,
                    it.deletedAt,
                    it.agencyId,
                    it.timeZone,
                    it.pmsProfileId,
                    it.address,
                    it.hotline,
                )
            }
        }
}
