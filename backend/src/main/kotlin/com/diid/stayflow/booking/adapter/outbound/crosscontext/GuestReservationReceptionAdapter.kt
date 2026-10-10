package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.ReservationReceptionGuests
import com.diid.stayflow.booking.application.port.outbound.StayIdentity
import com.diid.stayflow.booking.application.port.outbound.StayPerson
import com.diid.stayflow.guest.application.command.AssignReservationPeopleCommand
import com.diid.stayflow.guest.application.command.PersonInput
import com.diid.stayflow.guest.application.command.RegisterStayIdentitiesCommand
import com.diid.stayflow.guest.application.command.StayPersonInput
import com.diid.stayflow.guest.application.port.inbound.AssignReservationPeopleUseCase
import com.diid.stayflow.guest.application.port.inbound.RegisterStayIdentitiesUseCase

class GuestReservationReceptionAdapter(
    private val register: RegisterStayIdentitiesUseCase,
    private val assignment: AssignReservationPeopleUseCase,
) : ReservationReceptionGuests {
    override fun receive(
        accommodationId: String,
        reservationId: String,
        people: List<StayPerson>,
    ): List<StayIdentity> =
        bookingContext {
            val registered =
                register.execute(
                    RegisterStayIdentitiesCommand(
                        accommodationId,
                        null,
                        people.map { person ->
                            val data = person.person
                            StayPersonInput(
                                person.role,
                                PersonInput(
                                    data.fullName,
                                    data.dateOfBirth,
                                    data.documentType,
                                    data.documentNumber,
                                    data.phone,
                                    data.email,
                                    data.address,
                                    data.relation,
                                    data.gender,
                                    data.nationality,
                                    data.stayPurpose,
                                    data.stayPurposeDetail,
                                ),
                                person.identityId,
                                person.guestId,
                                person.ageGroup,
                            )
                        },
                    ),
                )
            assignment.execute(AssignReservationPeopleCommand(accommodationId, null, reservationId, registered.map { it.identityId }))
            registered.map { StayIdentity(it.identityId, it.guestId, it.ageGroup) }
        }
}
