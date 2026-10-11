package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.BookingStayGuests
import com.diid.stayflow.booking.application.port.outbound.DeclaredGroup
import com.diid.stayflow.booking.application.port.outbound.DeclaredPerson
import com.diid.stayflow.booking.application.port.outbound.StayIdentity
import com.diid.stayflow.booking.application.port.outbound.StayPerson
import com.diid.stayflow.booking.application.port.outbound.StayPersonData
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.guest.application.command.EnsureGuestProfileCommand
import com.diid.stayflow.guest.application.command.MarkCheckinGroupUsedCommand
import com.diid.stayflow.guest.application.command.PersonInput
import com.diid.stayflow.guest.application.command.RegisterStayIdentitiesCommand
import com.diid.stayflow.guest.application.command.ReleaseReservationPeopleCommand
import com.diid.stayflow.guest.application.command.ScheduleIdentityPurgeCommand
import com.diid.stayflow.guest.application.command.StayPersonInput
import com.diid.stayflow.guest.application.port.inbound.EnsureGuestProfileUseCase
import com.diid.stayflow.guest.application.port.inbound.MarkCheckinGroupUsedUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadCheckinGroupForReceptionUseCase
import com.diid.stayflow.guest.application.port.inbound.RegisterStayIdentitiesUseCase
import com.diid.stayflow.guest.application.port.inbound.ReleaseReservationPeopleUseCase
import com.diid.stayflow.guest.application.port.inbound.ScheduleIdentityPurgeUseCase
import com.diid.stayflow.guest.application.result.CheckinGroupResult
import java.time.Instant

/** Guest's system ports of a stay; they join the booking transaction. Personal data only passes through. */
class GuestBookingStayAdapter(
    private val register: RegisterStayIdentitiesUseCase,
    private val groups: ReadCheckinGroupForReceptionUseCase,
    private val markUsed: MarkCheckinGroupUsedUseCase,
    private val purge: ScheduleIdentityPurgeUseCase,
    private val ensure: EnsureGuestProfileUseCase,
    private val assignment: com.diid.stayflow.guest.application.port.inbound.AssignReservationPeopleUseCase,
    private val people: com.diid.stayflow.guest.application.port.inbound.ReadBookingPeopleUseCase,
    private val reservationPurge: com.diid.stayflow.guest.application.port.inbound.ScheduleReservationPurgeUseCase,
    private val release: ReleaseReservationPeopleUseCase,
) : BookingStayGuests {
    override fun occupants(
        accommodationId: String,
        bookingId: String,
    ) = occupants(accommodationId, setOf(bookingId))

    override fun occupants(
        accommodationId: String,
        bookingIds: Collection<String>,
    ): List<com.diid.stayflow.booking.domain.model.BookingOccupant> =
        if (bookingIds.isEmpty()) {
            emptyList()
        } else {
            bookingContext {
                people
                    .execute(
                        com.diid.stayflow.guest.application.query
                            .BookingPeopleQuery(accommodationId, bookingIds.toSet()),
                    ).map {
                        com.diid.stayflow.booking.domain.model.BookingOccupant(
                            it.identityId,
                            it.reservationId,
                            it.identityId,
                            it.guestId,
                            com.diid.stayflow.booking.domain.model.AgeGroup
                                .valueOf(it.ageGroup),
                            it.isPrimary,
                            it.erased,
                        )
                    }
            }
        }

    override fun assign(
        accommodationId: String,
        bookingId: String,
        reservationId: String,
        identityIds: List<String>,
    ) = bookingContext {
        assignment.execute(
            com.diid.stayflow.guest.application.command
                .AssignReservationPeopleCommand(accommodationId, bookingId, reservationId, identityIds),
        )
    }

    override fun scheduleReservationPurge(
        accommodationId: String,
        reservationId: String,
        bookerGuestId: String?,
    ) = bookingContext {
        reservationPurge.execute(
            com.diid.stayflow.guest.application.command
                .ScheduleReservationPurgeCommand(accommodationId, reservationId, bookerGuestId),
        )
    }

    override fun release(
        accommodationId: String,
        reservationId: String,
    ) {
        bookingContext { release.execute(ReleaseReservationPeopleCommand(accommodationId, reservationId)) }
    }

    override fun register(
        accommodationId: String,
        bookingId: String,
        people: List<StayPerson>,
    ): List<StayIdentity> =
        bookingContext {
            register
                .execute(
                    RegisterStayIdentitiesCommand(
                        accommodationId,
                        bookingId,
                        people.map { StayPersonInput(it.role, it.person.input(), it.identityId, it.guestId, it.ageGroup) },
                    ),
                ).map { StayIdentity(it.identityId, it.guestId, it.ageGroup) }
        }

    override fun declaredGroups(
        accommodationId: String,
        code: String,
    ): List<DeclaredGroup>? =
        bookingContext { groups.execute(accommodationId, code) }?.let { found ->
            listOf(found.group.declared())
        }

    override fun markGroupUsed(
        accommodationId: String,
        groupId: String,
    ) {
        bookingContext { markUsed.execute(MarkCheckinGroupUsedCommand(accommodationId, groupId)) }
    }

    override fun schedulePurge(
        accommodationId: String,
        bookingId: String,
        closedAt: Instant,
        bookerGuestId: String?,
    ) {
        bookingContext { purge.execute(ScheduleIdentityPurgeCommand(accommodationId, bookingId, closedAt, bookerGuestId)) }
    }

    /** Guest's field errors are renamed under [field], e.g. `people[0].phone`. */
    override fun ensureProfile(
        accommodationId: String,
        fullName: String,
        phone: String?,
        email: String?,
        nationality: String?,
        source: String,
        field: String,
    ): String =
        try {
            bookingContext {
                ensure.execute(EnsureGuestProfileCommand(accommodationId, fullName, phone, email, nationality, source)).guestId
            }
        } catch (failure: BookingOperationException) {
            val name = failure.params["field"] as? String ?: throw failure
            throw BookingOperationException(
                failure.code,
                failure.kind,
                failure.message ?: failure.code,
                failure.params + ("field" to "$field.$name"),
            )
        }

    private fun StayPersonData.input() =
        PersonInput(
            fullName,
            dateOfBirth,
            documentType,
            documentNumber,
            phone,
            email,
            address,
            relation,
            gender,
            nationality,
            stayPurpose,
            stayPurposeDetail,
        )

    private fun CheckinGroupResult.declared() =
        DeclaredGroup(
            id,
            status,
            expiresAt,
            people.map { identity ->
                DeclaredPerson(
                    identity.id,
                    identity.guestId,
                    identity.role,
                    identity.ageGroup,
                    identity.gender,
                    identity.nationality,
                    identity.person?.let {
                        StayPersonData(
                            it.fullName,
                            it.dateOfBirth.toString(),
                            it.documentType,
                            it.documentNumber,
                            it.phone,
                            it.email,
                            it.address,
                            it.relation,
                            identity.gender,
                            identity.nationality,
                            it.stayPurpose ?: purpose,
                            it.stayPurposeDetail,
                        )
                    },
                )
            },
            createdAt,
            deskOpenedAt,
            correctedAt,
            paymentMode,
        )
}
