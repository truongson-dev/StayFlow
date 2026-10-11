package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.CheckInPersonInput
import com.diid.stayflow.booking.application.command.CheckInRoomCommand
import com.diid.stayflow.booking.application.port.inbound.CheckInRoomUseCase
import com.diid.stayflow.booking.application.port.inbound.CheckInRoomsUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingProcessCapture
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingStayCharges
import com.diid.stayflow.booking.application.port.outbound.BookingStayCounter
import com.diid.stayflow.booking.application.port.outbound.BookingStayGuests
import com.diid.stayflow.booking.application.port.outbound.BookingStays
import com.diid.stayflow.booking.application.port.outbound.BookingSurcharges
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.CheckInDeclarationFact
import com.diid.stayflow.booking.application.port.outbound.CheckInFact
import com.diid.stayflow.booking.application.port.outbound.CheckInRoomFact
import com.diid.stayflow.booking.application.port.outbound.DeclaredGroup
import com.diid.stayflow.booking.application.port.outbound.DeclaredPerson
import com.diid.stayflow.booking.application.port.outbound.GuestQrNotifier
import com.diid.stayflow.booking.application.port.outbound.ReservationBilling
import com.diid.stayflow.booking.application.port.outbound.StayCredential
import com.diid.stayflow.booking.application.port.outbound.StayPerson
import com.diid.stayflow.booking.application.port.outbound.StayPersonData
import com.diid.stayflow.booking.application.result.CheckInResult
import com.diid.stayflow.booking.application.result.StayCredentialResult
import com.diid.stayflow.booking.domain.exception.BookingFailure
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.AgeGroup
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingHistoryAction
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.model.StayInterval
import com.diid.stayflow.booking.domain.model.optionalText
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.service.CapacityRule
import com.diid.stayflow.booking.domain.service.EarlySurchargeRule

/**
 * Contract 03 §3 "Check-in một phòng", one transaction under the room lock:
 *
 * ```text
 * booking CONFIRMED|CHECKED_IN on or after its arrival date, row PENDING ─► room of the row's type, free + READY
 *   ─► before the booked check-in time: the room type still has a room for those hours
 *   ─► people → guest RegisterStayIdentities ─► not in another room ─► capacity ─► occupants
 *   ─► reservation RegisterBookingStay (room OCCUPIED, guest QR) ─► row IN_HOUSE, booking CHECKED_IN
 *   ─► the room's early check-in surcharge (decided before any write) ─► history ─► fully seated check-in groups USED
 *   ─► a staff actor who may issue guest QRs gets GUEST_QR_READY on their own app to hand the QR over
 * ```
 *
 * The early check-in surcharge mirrors the late check-out one (B34): pricing quotes it for this room (B78: every room
 * of a group pays its own), capped at one night or at an HOUR package, and unless policy auto-applies it the clerk
 * applies or waives it (`applyEarlySurcharge`, see [EarlySurchargeRule]).
 *
 * `people[0]` is the primary declared occupant (any age), not necessarily the booker or payer; other
 * people keep their declared role, typed ones are MEMBER. A primary without a profile gets one (EnsureGuestProfile).
 */
class CheckInRoomService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val desk: BookingDesk,
    private val checker: RoomAvailabilityChecker,
    private val catalog: BookingRoomCatalog,
    private val guests: BookingStayGuests,
    private val stays: BookingStays,
    private val surcharges: BookingSurcharges,
    private val charges: BookingStayCharges,
    private val views: BookingViews,
    private val guestQr: GuestQrNotifier,
    private val process: BookingProcessCapture,
    private val billing: ReservationBilling,
    private val metrics: BookingStayCounter = BookingStayCounter.NONE,
) : CheckInRoomUseCase,
    CheckInRoomsUseCase {
    override fun execute(command: CheckInRoomCommand): CheckInResult = execute(listOf(command))

    override fun execute(commands: List<CheckInRoomCommand>): CheckInResult =
        bookingOperation {
            val first = commands.firstOrNull() ?: invalidField("rooms", "At least one room is required")
            if (commands.any { it.accommodationId != first.accommodationId || it.bookingId != first.bookingId }) {
                invalidField("rooms", "A pass checks rooms of one booking in")
            }
            if (commands.any { it.processCaseId != first.processCaseId }) {
                invalidField("processCaseId", "Every room of a pass reports into the same process case")
            }
            val processCaseId = optionalText(first.processCaseId, "processCaseId", MAX_PROCESS_CASE_ID)
            val rooms =
                commands.map { command ->
                    val code = command.checkinGroupCode?.trim()?.takeIf { it.isNotEmpty() }
                    val people = ReceptionPeople(guests).entries(command.people)
                    if (code == null && people.any { it.identityId != null }) {
                        invalidField("checkinGroupCode", "checkinGroupCode is required with identityId")
                    }
                    Room(command, people, code, command.roomId?.trim()?.takeIf { it.isNotEmpty() })
                }
            val scope = access.require(first.accommodationId, BookingPermission.STAY_CHECK_IN, write = true)
            val credential =
                try {
                    work.execute {
                        val admitted = rooms.map { checkIn(scope, it.command, it.people, it.code, it.requestedRoom, processCaseId) }
                        capture(admitted.map { it.fact })
                        admitted.last().credential
                    }
                } catch (failure: BookingFailure) {
                    throw unpriced(scope, failure)
                }
            CheckInResult(
                views.detail(scope, first.bookingId),
                StayCredentialResult(credential.accessToken, credential.expiresAt, credential.guestUrl, credential.reservationId),
            )
        }

    private class Room(
        val command: CheckInRoomCommand,
        val people: List<CheckInPersonInput>,
        val code: String?,
        val requestedRoom: String?,
    )

    private class Admitted(
        val credential: StayCredential,
        val fact: CheckInFact,
    )

    /**
     * A case the screen walked is one pass for all the rooms of the commit, so the process hears of them together; without
     * one, every room is recorded whole, as it always was.
     */
    private fun capture(facts: List<CheckInFact>) {
        val first = facts.first()
        if (first.processCaseId == null) {
            facts.forEach(process::checkedIn)
            return
        }
        process.checkedIn(
            first.copy(
                declarations = facts.flatMap { it.declarations },
                checkinGroupIds = facts.flatMap { it.checkinGroupIds }.distinct(),
                alongside =
                    facts.drop(1).map {
                        CheckInRoomFact(it.bookingId, it.bookingRoomId, it.reservationId, it.earlyCheckInSurcharge, it.credentialExpiresAt)
                    },
            ),
        )
    }

    private fun checkIn(
        scope: BookingScope,
        command: CheckInRoomCommand,
        people: List<CheckInPersonInput>,
        code: String?,
        requestedRoom: String?,
        processCaseId: String?,
    ): Admitted =
        work.execute {
            val booking = bookings.find(scope.id, command.bookingId, lock = true) ?: missing()
            val next = booking.checkIn(scope.now, scope.accommodation)
            val rows = bookings.rooms(scope.id, listOf(booking.id))
            val row = rows.firstOrNull { it.id == command.bookingRoomId } ?: missing("Booking room not found")
            row.requirePending()
            val roomId = requestedRoom ?: row.roomId ?: invalidField("roomId", "roomId is required")
            val room = catalog.rooms(scope.id, setOf(roomId)).singleOrNull() ?: invalidField("roomId", "Room not found")
            if (room.roomTypeId != row.roomTypeId) invalidField("roomId", "Room is not of the booked room type")
            if (rows.any { it.id != row.id && it.status.live && it.roomId == roomId }) {
                invalidField("roomId", "Another room of this booking holds the room")
            }
            // This room's own surcharge (B78), decided before anything is written.
            val early =
                surcharges.earlyCheckIn(scope, booking, row)?.let {
                    EarlySurchargeRule.decide(it, command.applyEarlySurcharge, access.seesFolio(scope))
                } ?: 0L
            val beforeCheckIn = scope.now.isBefore(booking.checkInAt)
            checker.lock(scope.id, listOf(roomId), if (beforeCheckIn) listOf(row.roomTypeId) else emptyList())
            // The stay starts now: an early arrival holds the room from now, a late one no longer needs the past.
            val interval = StayInterval(scope.now, booking.checkOutAt)
            checker.requireAvailable(scope, interval, listOf(room), excludeBookingId = booking.id, requireReady = true)
            // The hours before the booked check-in were not sold to this booking: the type must still have a room.
            if (beforeCheckIn) {
                checker.requireTypeCapacity(
                    scope,
                    StayInterval(scope.now, booking.checkInAt),
                    mapOf(row.roomTypeId to 1),
                    excludeBookingId = booking.id,
                )
            }

            val stayPeople =
                ReceptionPeople(guests).resolve(
                    scope,
                    booking.source.name,
                    people,
                    code,
                    setOfNotNull(booking.bookerGuestId, booking.stayingGuestId),
                )
            val registered = guests.register(scope.id, booking.id, stayPeople)
            check(registered.size == stayPeople.size) { "Guest returned a different identity count" }
            registered.map { it.identityId }.forEachIndexed { index, id ->
                if (registered.subList(0, index).any { it.identityId == id }) {
                    invalidField("people[$index]", "The same person is listed twice")
                }
            }
            val seated = guests.occupants(scope.id, booking.id)
            registered.forEachIndexed { index, identity ->
                seated.firstOrNull { it.identityId == identity.identityId }?.let {
                    conflict(
                        "The guest is already assigned to another room of the booking",
                        "BOOKING_GUEST_ALREADY_ASSIGNED",
                        mapOf("field" to "people[$index]", "bookingRoomId" to it.bookingRoomId),
                    )
                }
            }
            // Guest ages everyone from the birth date on the check-in day, a declared child turned 12 since included (CI-02).
            val ageGroups = registered.map { AgeGroup.valueOf(it.ageGroup) }
            val roomType =
                catalog.roomTypes(scope.id).firstOrNull { it.id == row.roomTypeId } ?: invalidField("roomId", "Room type not found")
            CapacityRule.require(roomType, ageGroups, row.id)
            val stay = stays.register(scope.id, roomId, scope.now, booking.checkOutAt, row.id)
            guests.assign(scope.id, booking.id, stay.reservationId, registered.map { it.identityId })
            bookings.updateRoom(row.checkIn(roomId, stay.reservationId, scope.now))
            val declarations = ReceptionPeople(guests).bound(scope, code, stayPeople)
            if (booking.folioLockedAt == null) {
                val mode = command.paymentMode ?: declarations.firstNotNullOfOrNull { it.paymentMode }
                charges.splitFolio(scope.id, booking.id, mode, rows.filter { it.status.live }.map { it.id })
            }
            billing.open(scope.id, stay.reservationId, null)
            desk.save(next)
            if (early > 0) charges.postEarlyCheckIn(scope.id, booking.id, row.id, early, EARLY_CHECK_IN, scope.actor)
            if (row.roomId != roomId) {
                desk.record(
                    scope,
                    next,
                    BookingHistoryAction.ROOM_ASSIGNED,
                    mapOf("bookingRoomId" to row.id, "roomId" to roomId, "previousRoomId" to row.roomId),
                )
            }
            desk.record(
                scope,
                next,
                BookingHistoryAction.ROOM_CHECKED_IN,
                mapOf(
                    "bookingRoomId" to row.id,
                    "roomId" to roomId,
                    "reservationId" to stay.reservationId,
                    "adults" to ageGroups.count { it == AgeGroup.ADULT },
                    "children" to ageGroups.count { it == AgeGroup.CHILD },
                    "earlyCheckInSurcharge" to early,
                    "from" to booking.status.name,
                    "to" to next.status.name,
                ),
            )
            val fact =
                CheckInFact(
                    scope.id,
                    booking.id,
                    row.id,
                    roomId,
                    stay.reservationId,
                    booking.source.name,
                    scope.actor?.id,
                    scope.now,
                    declarations.map {
                        CheckInDeclarationFact(it.createdAt ?: scope.now, it.deskOpenedAt, it.correctedAt, it.people.size)
                    },
                    declarations.any { scope.accommodation.today(it.createdAt ?: scope.now) < scope.accommodation.today(scope.now) },
                    row.roomId != roomId,
                    ageGroups.count { it == AgeGroup.ADULT },
                    ageGroups.count { it == AgeGroup.CHILD },
                    early,
                    stay.credential.expiresAt,
                    processCaseId,
                    declarations.map { it.groupId },
                )
            metrics.checkedIn()
            code?.let { groupCode ->
                guests.declaredGroups(scope.id, groupCode).orEmpty().forEach { group ->
                    guests.markGroupUsed(scope.id, group.groupId)
                }
            }
            GuestQrHandOver
                .notice(scope, booking.id, stay.credential, room.roomCode, stayPeople.first().person.fullName)
                ?.takeIf { access.allows(scope, BookingPermission.QR_GENERATE) }
                ?.let(guestQr::notify)
            Admitted(stay.credential, fact)
        }

    /** A refusal keeps its code but drops its money param for a caller without `billing.folio.read` (decision I9). */
    private fun unpriced(
        scope: BookingScope,
        failure: BookingFailure,
    ): BookingFailure {
        if (failure.code != EARLY_CONFIRM || AMOUNT !in failure.params || access.seesFolio(scope)) return failure
        return BookingFailure(failure.code, failure.kind, failure.message.orEmpty(), failure.params - AMOUNT)
    }

    private companion object {
        const val MAX_PEOPLE = 20
        const val MAX_PROCESS_CASE_ID = 64
        const val REPRESENTATIVE = "REPRESENTATIVE"
        const val MEMBER = "MEMBER"
        const val EARLY_CHECK_IN = "Phụ thu nhận phòng sớm"
        const val EARLY_CONFIRM = "BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED"
        const val AMOUNT = "amount"
    }
}
