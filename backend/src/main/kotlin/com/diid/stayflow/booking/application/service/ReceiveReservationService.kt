package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.CheckInPersonInput
import com.diid.stayflow.booking.application.command.ReceiveReservationCommand
import com.diid.stayflow.booking.application.port.inbound.ReceiveReservationUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingAudit
import com.diid.stayflow.booking.application.port.outbound.BookingAuditEvent
import com.diid.stayflow.booking.application.port.outbound.BookingLocks
import com.diid.stayflow.booking.application.port.outbound.BookingPricing
import com.diid.stayflow.booking.application.port.outbound.BookingProcessCapture
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingStayCounter
import com.diid.stayflow.booking.application.port.outbound.BookingStayGuests
import com.diid.stayflow.booking.application.port.outbound.BookingSurcharges
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.CheckInDeclarationFact
import com.diid.stayflow.booking.application.port.outbound.CheckInFact
import com.diid.stayflow.booking.application.port.outbound.GuestQrNotifier
import com.diid.stayflow.booking.application.port.outbound.QuoteRoomRequest
import com.diid.stayflow.booking.application.port.outbound.ReservationBilling
import com.diid.stayflow.booking.application.port.outbound.ReservationReceptionGuests
import com.diid.stayflow.booking.application.port.outbound.ReservationReceptionRecord
import com.diid.stayflow.booking.application.port.outbound.ReservationReceptionRequests
import com.diid.stayflow.booking.application.port.outbound.StayCredential
import com.diid.stayflow.booking.application.port.outbound.StayIdentity
import com.diid.stayflow.booking.application.port.outbound.StayPerson
import com.diid.stayflow.booking.application.result.ReceivedReservationResult
import com.diid.stayflow.booking.application.result.RegisteredReservationResult
import com.diid.stayflow.booking.application.result.StayCredentialResult
import com.diid.stayflow.booking.application.service.mapper.toResult
import com.diid.stayflow.booking.domain.exception.BookingFailure
import com.diid.stayflow.booking.domain.exception.BookingInvalidInputReason
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.AgeGroup
import com.diid.stayflow.booking.domain.model.BookableRoom
import com.diid.stayflow.booking.domain.model.BookableRoomType
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.ExternalStay
import com.diid.stayflow.booking.domain.model.ManagedReservation
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.StayInterval
import com.diid.stayflow.booking.domain.model.StayKind
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import com.diid.stayflow.booking.domain.service.CapacityRule
import com.diid.stayflow.booking.domain.service.EarlySurchargeRule
import com.diid.stayflow.booking.domain.service.ReservationPolicy
import java.time.temporal.ChronoUnit

/**
 * Walk-ins and declared groups arriving at the desk use the same locks, guest rules and occupancy coordinator as booked
 * arrivals. Where StayFlow is the PMS the stay is quoted and billed on its own folio; where an external PMS keeps the
 * money (T11) the arrival records only the room, its guests and their QR, and any money term is refused.
 */
class ReceiveReservationService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val checker: RoomAvailabilityChecker,
    private val catalog: BookingRoomCatalog,
    private val pricing: BookingPricing,
    private val guests: BookingStayGuests,
    private val reception: ReservationReceptionGuests,
    private val stays: ReservationStays,
    private val reservations: ManagedReservationRepository,
    private val billing: ReservationBilling,
    private val requests: ReservationReceptionRequests,
    private val locks: BookingLocks,
    private val accessStays: ReservationRepository,
    private val credentials: GuestCredentialIssuer,
    private val audit: BookingAudit,
    private val surcharges: BookingSurcharges,
    private val process: BookingProcessCapture,
    private val guestQr: GuestQrNotifier,
    private val metrics: BookingStayCounter = BookingStayCounter.NONE,
) : ReceiveReservationUseCase {
    private val policy = ReservationPolicy()

    override fun execute(command: ReceiveReservationCommand) =
        receive(command.copy(checkOut = command.checkOut.truncatedTo(ChronoUnit.SECONDS)))

    private fun receive(command: ReceiveReservationCommand) =
        bookingOperation {
            val scope = access.requireDesk(command.accommodationId, BookingPermission.STAY_CHECK_IN)
            val kind = StayKind.deskArrival(scope.accommodation.native)
            if (!kind.priced) policy.requireMoneyFreeArrival(command.ratePlan, command.sharedFolioId, command.applyEarlySurcharge)
            val input = ReceptionPeople(guests).entries(command.people)
            val code = command.checkinGroupCode?.trim()?.takeIf { it.isNotEmpty() }
            if (code == null &&
                input.any { it.identityId != null }
            ) {
                invalidField("checkinGroupCode", "checkinGroupCode is required with identityId")
            }
            if (command.idempotencyKey.isBlank() ||
                command.idempotencyKey.length > 200
            ) {
                invalidField("Idempotency-Key", "Submission key must contain 1 to 200 characters")
            }
            val fingerprint = receptionFingerprint(command)
            work.execute {
                val actor = scope.author()
                locks.acquire(scope.id, "reservation:receive:${actor.type}:${actor.id}:${command.idempotencyKey}")
                requests.find(scope.id, actor, command.idempotencyKey)?.let { previous ->
                    if (previous.fingerprint !=
                        fingerprint
                    ) {
                        conflict("Submission key belongs to another reception", "RESERVATION_IDEMPOTENCY_CONFLICT")
                    }
                    val current =
                        accessStays.find(previous.reservationId)?.takeIf { it.accommodationId == scope.id }
                            ?: missing("Reservation not found")
                    val credential = if (current.checkoutFinalizedAt == null) credentials.issue(current, scope.id, scope.now) else null
                    return@execute ReceivedReservationResult(
                        current.toResult(),
                        if (current.kind.priced) billing.open(scope.id, current.id, command.sharedFolioId) else null,
                        credential?.let { StayCredentialResult(it.accessToken, it.expiresAt, it.guestUrl, current.id) },
                        idempotent = true,
                    )
                }
                val interval = stayInterval(scope.now, command.checkOut)
                val room = catalog.rooms(scope.id, setOf(command.roomId)).singleOrNull() ?: invalidField("roomId", "Room not found")
                checker.lock(scope.id, listOf(room.roomId), listOf(room.roomTypeId))
                checker.requireAvailable(scope, interval, listOf(room))
                if (room.statusCode !in kind.arrivalRoomStatuses) {
                    conflict(
                        "Room is not ready for check-in",
                        "BOOKING_ROOM_NOT_READY",
                        mapOf("roomId" to room.roomId, "statusCode" to room.statusCode),
                    )
                }
                checker.requireTypeCapacity(scope, interval, mapOf(room.roomTypeId to 1))
                val type =
                    catalog.roomTypes(scope.id).singleOrNull { it.id == room.roomTypeId } ?: invalidField("roomId", "Room type not found")
                val admission =
                    if (kind.priced) {
                        priced(scope, command, room, type, interval, code, input)
                    } else {
                        moneyFree(scope, room, type, interval, code, input)
                    }
                val registered = admission.registered
                val people = admission.people
                val identities = admission.identities
                val folioId = admission.folioId
                val declarations = ReceptionPeople(guests).bound(scope, code, people)
                process.checkedIn(
                    CheckInFact(
                        scope.id,
                        null,
                        registered.reservation.id,
                        room.roomId,
                        registered.reservation.id,
                        "WALKIN",
                        scope.actor?.id,
                        scope.now,
                        declarations.map {
                            CheckInDeclarationFact(
                                it.createdAt ?: scope.now,
                                it.deskOpenedAt,
                                it.correctedAt,
                                it.people.size,
                            )
                        },
                        declarations.any { scope.accommodation.today(it.createdAt ?: scope.now) < scope.accommodation.today(scope.now) },
                        true,
                        identities.count { it.ageGroup == AgeGroup.ADULT.name },
                        identities.count { it.ageGroup == AgeGroup.CHILD.name },
                        admission.early,
                        registered.guestCredential.expiresAt,
                    ),
                )
                metrics.checkedIn()
                code?.let {
                    guests.declaredGroups(scope.id, it).orEmpty().forEach { group ->
                        guests.markGroupUsed(scope.id, group.groupId)
                    }
                }
                val credential = registered.guestCredential
                GuestQrHandOver
                    .notice(
                        scope,
                        null,
                        StayCredential(credential.accessToken, credential.expiresAt, credential.guestUrl, registered.reservation.id),
                        room.roomCode,
                        people.first().person.fullName,
                    )?.takeIf { access.allows(scope, BookingPermission.QR_GENERATE) }
                    ?.let(guestQr::notify)
                requests.insert(
                    scope.id,
                    actor,
                    command.idempotencyKey,
                    ReservationReceptionRecord(fingerprint, registered.reservation.id),
                )
                audit.record(
                    BookingAuditEvent(
                        scope.id,
                        "stay.checked_in",
                        actor.type,
                        actor.id,
                        "reservation",
                        registered.reservation.id,
                        scope.now,
                        details = mapOf("source" to "WALKIN", "roomId" to room.roomId) + listOfNotNull(folioId?.let { "folioId" to it }),
                        links = listOf("room" to room.roomId) + listOfNotNull(folioId?.let { "folio" to it }),
                    ),
                )
                ReceivedReservationResult(
                    registered.reservation,
                    folioId,
                    StayCredentialResult(credential.accessToken, credential.expiresAt, credential.guestUrl, registered.reservation.id),
                )
            }
        }

    /** StayFlow is the PMS: the walk-in is quoted, may draw the early check-in surcharge and opens its own folio. */
    private fun priced(
        scope: BookingScope,
        command: ReceiveReservationCommand,
        room: BookableRoom,
        type: BookableRoomType,
        interval: StayInterval,
        code: String?,
        input: List<CheckInPersonInput>,
    ): Admission {
        val quote =
            pricing
                .quote(
                    scope.id,
                    interval.from,
                    interval.to,
                    listOf(QuoteRoomRequest(type.id, command.ratePlan ?: "DAY")),
                    null,
                    null,
                ).rooms
                .single()
        if (quote.ratePlan == "DAY" && quote.dates.any { !it.date.isBefore(scope.accommodation.dateOf(interval.to)) }) {
            invalidField(
                "checkOut",
                "A day-rate stay leaves on a later date; sell a same-day stay by the hour",
                BookingInvalidInputReason.DAY_RATE_REQUIRES_LATER_DATE,
            )
        }
        val early =
            try {
                EarlySurchargeRule.decide(
                    surcharges.earlyCheckIn(scope.id, scope.now, interval.to, scope.now, type.id, quote.ratePlan),
                    command.applyEarlySurcharge,
                    access.seesFolio(scope),
                )
            } catch (failure: BookingFailure) {
                if (!access.seesFolio(scope) && failure.code == EarlySurchargeRule.CONFIRM_REQUIRED) {
                    throw BookingFailure(failure.code, failure.kind, failure.message.orEmpty(), failure.params - "amount")
                }
                throw failure
            }
        val people = ReceptionPeople(guests).resolve(scope, "WALKIN", input, code)
        val registered = stays.register(scope.id, room.roomId, scope.now, interval.to, scope.now, StayKind.WALK_IN)
        val identities = reception.receive(scope.id, registered.reservation.id, people)
        CapacityRule.require(type, identities.map { AgeGroup.valueOf(it.ageGroup) }, registered.reservation.id)
        reservations.update(
            ManagedReservation(
                registered.reservation.id,
                scope.id,
                null,
                room.roomId,
                type.id,
                RatePlan.parse(quote.ratePlan, "ratePlan"),
                BookingRoomStatus.IN_HOUSE,
                scope.now,
                null,
                quote.baseAmount,
                quote.roomTotal,
                quote.dates,
                code = registered.reservation.code,
                expiresAt = registered.reservation.expiresAt,
            ),
        )
        val folioId = billing.open(scope.id, registered.reservation.id, command.sharedFolioId)
        billing.roomCharge(scope.id, registered.reservation.id, type.name, quote.roomTotal, scope.author())
        if (early > 0) billing.surcharge(scope.id, registered.reservation.id, early, early = true, scope.author())
        return Admission(registered, people, identities, early, folioId)
    }

    /**
     * An external PMS keeps the money (T11): the group gets a [StayKind.EXTERNAL] stay, its guests and their QR, and
     * nothing is quoted, billed or surcharged; the command carries no money term ([ReservationPolicy.requireMoneyFreeArrival]).
     */
    private fun moneyFree(
        scope: BookingScope,
        room: BookableRoom,
        type: BookableRoomType,
        interval: StayInterval,
        code: String?,
        input: List<CheckInPersonInput>,
    ): Admission {
        val people = ReceptionPeople(guests).resolve(scope, "WALKIN", input, code)
        val registered = stays.register(scope.id, room.roomId, scope.now, interval.to, scope.now, StayKind.EXTERNAL)
        val identities = reception.receive(scope.id, registered.reservation.id, people)
        CapacityRule.require(type, identities.map { AgeGroup.valueOf(it.ageGroup) }, registered.reservation.id)
        reservations.admit(
            ExternalStay(
                registered.reservation.id,
                scope.id,
                room.roomId,
                type.id,
                BookingRoomStatus.IN_HOUSE,
                scope.now,
                null,
                registered.reservation.code,
                registered.reservation.expiresAt,
            ),
        )
        return Admission(registered, people, identities, 0, null)
    }

    private class Admission(
        val registered: RegisteredReservationResult,
        val people: List<StayPerson>,
        val identities: List<StayIdentity>,
        val early: Long,
        val folioId: String?,
    )
}
