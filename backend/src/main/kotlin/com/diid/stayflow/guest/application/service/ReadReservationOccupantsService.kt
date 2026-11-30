package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.port.inbound.ReadReservationOccupantsUseCase
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.port.outbound.PersonalDataProtection
import com.diid.stayflow.guest.application.query.ReservationOccupantsQuery
import com.diid.stayflow.guest.application.result.ReservationOccupantResult
import com.diid.stayflow.guest.domain.exception.invalidGuestInput
import com.diid.stayflow.guest.domain.port.outbound.GuestIdentityRepository

class ReadReservationOccupantsService(
    private val work: GuestUnitOfWork,
    private val identities: GuestIdentityRepository,
    private val protection: PersonalDataProtection,
    private val boundary: GuestBoundary,
) : ReadReservationOccupantsUseCase {
    override fun execute(query: ReservationOccupantsQuery) =
        boundary.execute {
            if (query.accommodationId.isBlank() || query.reservationIds.size > 500 || query.reservationIds.any(String::isBlank)) {
                invalidGuestInput("reservationIds", "Expected up to 500 scoped reservation ids")
            }
            work.execute {
                identities.findByReservations(query.accommodationId, query.reservationIds).map { person ->
                    ReservationOccupantResult(
                        person.id,
                        person.guestId,
                        requireNotNull(person.reservationId),
                        person.ageGroup.name,
                        person.isPrimary,
                        person.sealed?.takeIf { query.includeNames && !person.purged }?.let {
                            protection.open(query.accommodationId, person.id, it).fullName
                        },
                        person.purged,
                    )
                }
            }
        }
}
