package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.command.AssignReservationPeopleCommand
import com.diid.stayflow.guest.application.command.ReleaseReservationPeopleCommand
import com.diid.stayflow.guest.application.command.ScheduleReservationPurgeCommand
import com.diid.stayflow.guest.application.port.inbound.AssignReservationPeopleUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadBookingPeopleUseCase
import com.diid.stayflow.guest.application.port.inbound.ReleaseReservationPeopleUseCase
import com.diid.stayflow.guest.application.port.inbound.ScheduleReservationPurgeUseCase
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.query.BookingPeopleQuery
import com.diid.stayflow.guest.application.result.ReservationPersonResult
import com.diid.stayflow.guest.domain.exception.guestConflict
import com.diid.stayflow.guest.domain.exception.guestNotFound
import com.diid.stayflow.guest.domain.exception.invalidGuestInput
import com.diid.stayflow.guest.domain.port.outbound.GuestIdentityRepository
import java.time.Clock

class ReservationPeopleService(
    private val work: GuestUnitOfWork,
    private val identities: GuestIdentityRepository,
    private val retention: IdentityRetention,
    private val clock: Clock,
    private val boundary: GuestBoundary,
) : AssignReservationPeopleUseCase,
    ReadBookingPeopleUseCase,
    ScheduleReservationPurgeUseCase,
    ReleaseReservationPeopleUseCase,
    com.diid.stayflow.guest.application.port.inbound.ReadGuestBookingIdsUseCase {
    override fun bookingIds(
        accommodationId: String,
        guestId: String,
    ): List<String> =
        boundary.execute {
            work.execute { identities.bookingIdsForGuest(accommodationId, guestId) }
        }

    override fun execute(command: AssignReservationPeopleCommand) =
        boundary.execute {
            work.execute {
                if (command.identityIds.isEmpty() || command.identityIds.distinct().size != command.identityIds.size) {
                    invalidGuestInput("people", "Select at least one person without duplicates")
                }
                val people =
                    command.identityIds.sorted().associateWith {
                        identities.find(command.accommodationId, it, lock = true)
                            ?: guestNotFound()
                    }
                command.identityIds.forEachIndexed { index, id ->
                    val person = people.getValue(id)
                    if (person.purged) GuestPeople.purged()
                    if (person.bookingId != command.bookingId ||
                        (person.reservationId != null && person.reservationId != command.reservationId)
                    ) {
                        guestConflict("BOOKING_GUEST_ALREADY_ASSIGNED", "The person belongs to another stay")
                    }
                    identities.update(
                        person.copy(reservationId = command.reservationId, isPrimary = index == 0, updatedAt = clock.instant()),
                    )
                }
            }
        }

    override fun execute(query: BookingPeopleQuery): List<ReservationPersonResult> =
        boundary.execute {
            work.execute {
                identities.findByBookings(query.accommodationId, query.bookingIds).mapNotNull { person ->
                    person.reservationId?.let {
                        ReservationPersonResult(
                            person.id,
                            person.guestId,
                            it,
                            person.ageGroup.name,
                            person.isPrimary,
                            person.purged,
                        )
                    }
                }
            }
        }

    /** A reversed check-in: the stay's people keep their booking but leave the room and its primary seat. */
    override fun execute(command: ReleaseReservationPeopleCommand): Int =
        boundary.execute {
            work.execute {
                val now = clock.instant()
                identities
                    .findByReservation(command.accommodationId, command.reservationId)
                    .map { it.id }
                    .sorted()
                    .mapNotNull { identities.find(command.accommodationId, it, lock = true) }
                    .filter { it.reservationId == command.reservationId }
                    .onEach { identities.update(it.copy(reservationId = null, isPrimary = false, updatedAt = now)) }
                    .size
            }
        }

    /** A stay that ends now queues its people and the booker; data a still-open booking needs waits for it. */
    override fun execute(command: ScheduleReservationPurgeCommand) =
        boundary.execute {
            work.execute {
                val now = clock.instant()
                retention.schedule(
                    command.accommodationId,
                    identities.findByReservation(command.accommodationId, command.reservationId),
                    listOfNotNull(command.bookerGuestId),
                    now,
                    now,
                )
            }
        }
}
