package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.BookerInput
import com.diid.stayflow.booking.application.port.outbound.BookingFolios
import com.diid.stayflow.booking.application.port.outbound.BookingGuests
import com.diid.stayflow.booking.application.port.outbound.BookingLocks
import com.diid.stayflow.booking.application.port.outbound.BookingPolicies
import com.diid.stayflow.booking.application.port.outbound.BookingPricing
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingStayGuests
import com.diid.stayflow.booking.application.port.outbound.CancelledFolio
import com.diid.stayflow.booking.application.port.outbound.QuoteRoomRequest
import com.diid.stayflow.booking.application.port.outbound.RoomCharge
import com.diid.stayflow.booking.application.port.outbound.StayQuote
import com.diid.stayflow.booking.domain.exception.BookingInvalidInputReason
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.model.BookableRoom
import com.diid.stayflow.booking.domain.model.BookableRoomType
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingCode
import com.diid.stayflow.booking.domain.model.BookingHistoryAction
import com.diid.stayflow.booking.domain.model.BookingRoom
import com.diid.stayflow.booking.domain.model.BookingSource
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.StayInterval
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** A validated create or walk-in request. */
data class NewBooking(
    val bookerGuestId: String?,
    val booker: BookerInput?,
    val source: BookingSource,
    val status: BookingStatus,
    val interval: StayInterval,
    val rooms: List<RoomRequest>,
    val voucherCode: String?,
    val note: String?,
    val bookingForOther: Boolean = false,
    val stayingGuestId: String? = null,
    val stayingGuest: BookerInput? = null,
)

/** Rows per room type a plan adds, for [RoomAvailabilityChecker.requireTypeCapacity]. */
internal fun List<PlannedRoom>.demand(): Map<String, Int> = groupingBy { it.roomType.id }.eachCount()

/** Business columns of a row for `booking_history.detail`. */
internal fun BookingRoom.historyDetail(): Map<String, Any?> =
    mapOf(
        "bookingRoomId" to id,
        "roomTypeId" to roomTypeId,
        "roomId" to roomId,
        "ratePlan" to ratePlan.name,
        "roomTotal" to roomTotal,
        "status" to status.name,
    )

/** One requested room of a create or edit; [field] names it in errors, e.g. `rooms[1]`. */
data class RoomRequest(
    val field: String,
    val bookingRoomId: String?,
    val roomTypeId: String?,
    val roomId: String?,
    val ratePlan: String?,
)

/**
 * A validated room request: an active room type and, when assigned, a room of that type. [pricedUntil] is the
 * check-out an extended row is already priced to, so the quote covers only the added part.
 */
data class PlannedRoom(
    val existing: BookingRoom?,
    val roomType: BookableRoomType,
    val room: BookableRoom?,
    val ratePlan: RatePlan?,
    val pricedUntil: Instant? = null,
)

/**
 * The write steps create, walk-in, edit, cancel and the jobs share: booker, room plan, quote, code, folio lines,
 * voucher, closing and history. Every method runs inside the caller's unit of work.
 */
class BookingDesk(
    private val bookings: BookingRepository,
    private val catalog: BookingRoomCatalog,
    private val guests: BookingGuests,
    private val pricing: BookingPricing,
    private val folios: BookingFolios,
    private val locks: BookingLocks,
    private val checker: RoomAvailabilityChecker,
    private val policies: BookingPolicies,
    private val stayGuests: BookingStayGuests,
    private val journal: BookingJournal,
) {
    /**
     * Create and walk-in in the caller's transaction: booker → room locks → availability → quote → code → booking and
     * rows → folio → voucher and room charges → history. Returns the new booking id.
     */
    fun open(
        scope: BookingScope,
        request: NewBooking,
        requireReady: Boolean,
    ): String {
        Booking.requireCheckInNotPast(request.interval.from, scope.now)
        val bookerId = booker(scope, request.bookerGuestId, request.booker, request.source)
        if (!request.bookingForOther && (request.stayingGuestId != null || request.stayingGuest != null)) {
            invalidField("stayingGuest", "Send an intended guest only when booking for another person")
        }
        val stayingGuestId =
            if (request.bookingForOther) {
                booker(scope, request.stayingGuestId, request.stayingGuest, request.source, field = "stayingGuest")
            } else {
                bookerId
            }
        val planned = plan(scope, request.rooms)
        val assigned = planned.mapNotNull { it.room }
        checker.lock(scope.id, assigned.map { it.roomId }, planned.map { it.roomType.id })
        checker.requireAvailable(scope, request.interval, assigned, requireReady = requireReady)
        checker.requireTypeCapacity(scope, request.interval, planned.demand())
        val id = UUID.randomUUID().toString()
        val quote = quote(scope, request.interval, planned, request.voucherCode, null)
        requireNightlyDeparture(scope, request.interval, planned, quote, datesChanged = true)
        val booking =
            Booking
                .create(
                    id,
                    scope.id,
                    nextCode(scope),
                    bookerId,
                    request.source,
                    request.status,
                    request.interval.from,
                    request.interval.to,
                    quote.voucherCode,
                    request.note,
                    policies.hold(scope.id),
                    scope.author(),
                    scope.now,
                ).copy(bookingForOther = request.bookingForOther, stayingGuestId = stayingGuestId)
        bookings.insert(booking)
        val rows = newRows(booking, planned, quote, scope.now)
        rows.forEach(bookings::insertRoom)
        folios.open(scope.id, booking.id)
        charge(scope, booking, rows, quote.subtotal)
        record(scope, booking, BookingHistoryAction.CREATED, booking.snapshot() + ("rooms" to rows.map { it.historyDetail() }))
        return booking.id
    }

    /** Exactly one of an existing guest id and booker contact data; a name is enough, the phone stays optional. */
    fun booker(
        scope: BookingScope,
        bookerGuestId: String?,
        booker: BookerInput?,
        source: BookingSource,
        field: String = "booker",
        validateOnly: Boolean = false,
    ): String {
        val id = bookerGuestId?.trim()?.takeIf { it.isNotEmpty() }
        if ((id == null) == (booker == null)) invalidField(field, "Send exactly one of bookerGuestId and booker")
        if (id != null) {
            guests.names(scope.id, listOf(id)).singleOrNull()
                ?: invalidField(if (field == "booker") "bookerGuestId" else "stayingGuestId", "Guest not found")
            return id
        }
        val contact = requireNotNull(booker)
        val fullName =
            contact.fullName?.trim()?.takeIf { it.isNotEmpty() } ?: invalidField("$field.fullName", "booker.fullName is required")
        return try {
            if (validateOnly) {
                guests.validateContact(scope.id, fullName, contact.phone, contact.email, source.name)
                    ?: return "preview-contact"
            } else {
                guests.ensure(
                    scope.id,
                    fullName,
                    contact.phone?.trim()?.takeIf { it.isNotEmpty() },
                    contact.email?.trim()?.takeIf { it.isNotEmpty() },
                    source.name,
                )
            }
        } catch (failure: com.diid.stayflow.booking.application.result.BookingOperationException) {
            val originalField = failure.params["field"] as? String ?: throw failure
            throw com.diid.stayflow.booking.application.result.BookingOperationException(
                failure.code,
                failure.kind,
                failure.message ?: failure.code,
                failure.params + ("field" to originalField.replaceFirst("booker", field)),
            )
        }
    }

    /** Validates room types, rooms and plans; [existing] resolves `bookingRoomId` of an edit. */
    fun plan(
        scope: BookingScope,
        requests: List<RoomRequest>,
        existing: Map<String, BookingRoom> = emptyMap(),
    ): List<PlannedRoom> {
        if (requests.isEmpty() || requests.size > MAX_ROOMS) invalidField("rooms", "A booking has 1 to $MAX_ROOMS rooms")
        val types = catalog.roomTypes(scope.id).associateBy { it.id }
        val roomIds = requests.mapNotNull { it.roomId?.trim()?.takeIf(String::isNotEmpty) }.toSet()
        val rooms = if (roomIds.isEmpty()) emptyMap() else catalog.rooms(scope.id, roomIds).associateBy { it.roomId }
        val seenRooms = mutableSetOf<String>()
        val seenRows = mutableSetOf<String>()
        return requests.map { request ->
            val row =
                request.bookingRoomId?.let { id ->
                    val found = existing[id] ?: invalidField("${request.field}.bookingRoomId", "Booking room not found")
                    if (!seenRows.add(id)) invalidField("${request.field}.bookingRoomId", "A booking room is listed once")
                    found.also { it.requirePending() }
                }
            val roomId = request.roomId?.trim()?.takeIf { it.isNotEmpty() }
            val room = roomId?.let { rooms[it] ?: invalidField("${request.field}.roomId", "Room not found") }
            val typeId = request.roomTypeId?.trim()?.takeIf { it.isNotEmpty() } ?: room?.roomTypeId ?: row?.roomTypeId
            val type =
                typeId?.let { types[it] }?.takeIf { it.isActive }
                    ?: invalidField("${request.field}.roomTypeId", "Room type not found")
            if (room != null) {
                if (room.roomTypeId != type.id) invalidField("${request.field}.roomId", "Room is not of the requested room type")
                if (!seenRooms.add(room.roomId)) invalidField("${request.field}.roomId", "A room is booked once per booking")
            }
            val plan = request.ratePlan?.let { RatePlan.parse(it, "${request.field}.ratePlan") } ?: row?.ratePlan
            PlannedRoom(row, type, room, plan)
        }
    }

    fun quote(
        scope: BookingScope,
        interval: StayInterval,
        rooms: List<PlannedRoom>,
        voucherCode: String?,
        bookingId: String?,
        givenUp: Long = 0,
    ): StayQuote {
        val quote =
            pricing.quote(
                scope.id,
                interval.from,
                interval.to,
                rooms.map { QuoteRoomRequest(it.roomType.id, it.ratePlan?.name, it.pricedUntil) },
                voucherCode,
                bookingId,
                givenUp,
            )
        check(quote.rooms.size == rooms.size) { "Pricing returned a different room count" }
        return quote
    }

    /**
     * CO-09: a DAY room sells nights, so its stay leaves on a later date than the business date it arrives on, as OPERA,
     * Cloudbeds and ezCloud require a departure after the arrival for a nightly rate; a same-day stay is sold by the
     * hour. Pricing charges such a stay its arrival night (a night that runs to the next day's check-out time) while the
     * booked check-out still falls that day, so the guest would pay that night and a late fee from the booked time.
     * Told by the quote: a DAY room priced on the check-out date (an arrival before the business-day close, B76,
     * belongs to the previous date and stays one night). Only a room this request sets is held to it: a new row, a
     * row whose rate plan changes, or every row when the dates change; a row booked before the rule keeps being
     * edited (notes, room, voucher) as it is. [planned] and [quote] are in the same order.
     */
    fun requireNightlyDeparture(
        scope: BookingScope,
        interval: StayInterval,
        planned: List<PlannedRoom>,
        quote: StayQuote,
        datesChanged: Boolean,
    ) {
        val departure = scope.accommodation.dateOf(interval.to)
        val sameDay =
            planned.zip(quote.rooms).any { (plan, room) ->
                val set = datesChanged || plan.existing == null || plan.ratePlan != plan.existing.ratePlan
                set && room.ratePlan == RatePlan.DAY.name && room.dates.any { !it.date.isBefore(departure) }
            }
        if (sameDay) {
            invalidField(
                "checkOut",
                "A day-rate stay leaves on a later date than it arrives; sell a same-day stay by the hour",
                BookingInvalidInputReason.DAY_RATE_REQUIRES_LATER_DATE,
            )
        }
    }

    /** `BK<YY>-<NNNN>`: max + 1 of the business year under an advisory lock on (accommodation, prefix). */
    fun nextCode(scope: BookingScope): String {
        val prefix = BookingCode.prefix(scope.accommodation.today(scope.now))
        locks.acquire(scope.id, "$CODE_LOCK$prefix")
        return BookingCode.next(prefix, bookings.lastCodeSequence(scope.id, prefix))
    }

    /** Rows of a new booking, in quote order. */
    fun newRows(
        booking: Booking,
        planned: List<PlannedRoom>,
        quote: StayQuote,
        now: Instant,
    ): List<BookingRoom> =
        planned.zip(quote.rooms).map { (plan, priced) ->
            BookingRoom.pending(
                UUID.randomUUID().toString(),
                booking,
                plan.roomType.id,
                plan.room?.roomId,
                RatePlan.parse(priced.ratePlan, "ratePlan"),
                priced.baseAmount,
                priced.roomTotal,
                priced.dates,
                now,
            )
        }

    /**
     * Redeems (or swaps) the booking's voucher against [subtotal], the room prices of the whole stay, releases it when
     * the booking has none, and replaces the folio's ROOM and DISCOUNT lines with [rows]. Rooms worth [givenUp] that left
     * with this change take their share of the voucher along, so what stays keeps the rest even below the minimum spend.
     */
    fun charge(
        scope: BookingScope,
        booking: Booking,
        rows: List<BookingRoom>,
        subtotal: Long,
        givenUp: Long = 0,
    ) {
        val code = booking.voucherCode
        val discount =
            if (code == null) {
                pricing.release(scope.id, booking.id)
                0L
            } else {
                pricing.redeem(scope.id, booking.id, code, subtotal, givenUp)
            }
        post(scope, booking, rows, discount)
    }

    private fun post(
        scope: BookingScope,
        booking: Booking,
        rows: List<BookingRoom>,
        discount: Long,
    ) {
        val types = catalog.roomTypes(scope.id).associateBy { it.id }
        folios.replaceRoomCharges(
            scope.id,
            booking.id,
            rows.map { RoomCharge(it.id, types[it.roomTypeId]?.name ?: it.roomTypeId, it.roomTotal) },
            discount,
            booking.voucherCode?.let { "Voucher $it" },
        )
    }

    /**
     * Cancel, hold expiry and no-show: PENDING rows give their room back (as NO_SHOW when [next] is a no-show), the
     * voucher is released and the folio cancelled. With [keepPaid] the money paid is kept as lines described by
     * [feeDescription]; [detail] writes that amount in the history. A settled folio closes, money left keeps it open.
     * A balance still owed moves to a receivable of the booker while the profile can be read; a profile with no name
     * left names nobody, so the amount stays on the open folio for the desk. The booking's guests then enter retention,
     * as a checkout puts them, a no-show's reinstate window included.
     */
    fun close(
        scope: BookingScope,
        current: Booking,
        next: Booking,
        action: BookingHistoryAction,
        keepPaid: Boolean,
        feeDescription: String = CANCELLATION_FEE,
        detail: (Long) -> Map<String, Any?> = { emptyMap() },
    ) {
        bookings
            .rooms(scope.id, listOf(current.id))
            .filter { it.status.live }
            .forEach { bookings.updateRoom(if (next.status == BookingStatus.NO_SHOW) it.noShow(scope.now) else it.cancelled(scope.now)) }
        save(next)
        pricing.release(scope.id, current.id)
        // A folio already settled and closed (e.g. refunded after a cancel that failed half-way) needs no second close.
        val folio =
            if (folios.current(scope.id, current.id).status == OPEN) {
                folios.cancel(scope.id, current.id, keepPaid, feeDescription, scope.actor)
            } else {
                CancelledFolio(0L, 0L)
            }
        if (folio.balance > 0) {
            guests.debtor(scope.id, next.bookerGuestId)?.let {
                folios.transferOwed(scope.id, next.id, folio.balance, it, scope.actor)
            }
        }
        stayGuests.schedulePurge(scope.id, next.id, scope.now, next.bookerGuestId)
        record(scope, next, action, mapOf("from" to current.status.name, "to" to next.status.name) + detail(folio.kept))
    }

    /**
     * Posts what each of [rows] given up leaves behind: its share of the money paid, by room price, against the rooms
     * worth [remaining] that stay. Returns the amount per row id, 0 included.
     */
    fun chargeRoomFees(
        scope: BookingScope,
        booking: Booking,
        rows: List<BookingRoom>,
        remaining: Long,
        description: String,
    ): Map<String, Long> {
        val fees = roomFees(scope, booking, rows, remaining)
        fees.forEach { (roomId, fee) ->
            if (fee > 0) folios.postRoomFee(scope.id, booking.id, roomId, fee, description, scope.actor)
        }
        return fees
    }

    /** The same shares are used for preview and posting. */
    fun roomFees(
        scope: BookingScope,
        booking: Booking,
        rows: List<BookingRoom>,
        remaining: Long,
    ): Map<String, Long> {
        if (rows.isEmpty()) return emptyMap()
        return folios.roomFees(scope.id, booking.id, rows.associate { it.id to it.roomTotal }, remaining)
    }

    fun save(next: Booking) = journal.save(next)

    fun record(
        scope: BookingScope,
        booking: Booking,
        action: BookingHistoryAction,
        detail: Map<String, Any?>,
    ) = journal.record(scope, booking, action, detail)

    companion object {
        const val MAX_ROOMS = 50
        private const val OPEN = "OPEN"
        const val CANCELLATION_FEE = "Phí hủy phòng"
        const val NO_SHOW_FEE = "Phí không đến"
        private const val CODE_LOCK = "booking:code:"
    }
}

/** A requested stay: check-out after check-in, shorter than [MAX_STAY_DAYS] days. */
internal fun stayInterval(
    checkIn: Instant?,
    checkOut: Instant?,
): StayInterval {
    val from = checkIn ?: invalidField("checkIn", "checkIn is required", BookingInvalidInputReason.CHECK_IN_REQUIRED)
    val to = checkOut ?: invalidField("checkOut", "checkOut is required", BookingInvalidInputReason.CHECK_OUT_REQUIRED)
    if (!to.isAfter(from)) {
        invalidField("checkOut", "Check-out must be after check-in", BookingInvalidInputReason.CHECK_OUT_MUST_BE_AFTER_CHECK_IN)
    }
    if (Duration.between(from, to).toDays() >= MAX_STAY_DAYS) {
        invalidField("checkOut", "A stay lasts less than $MAX_STAY_DAYS days", BookingInvalidInputReason.STAY_DURATION_LIMIT_EXCEEDED)
    }
    return StayInterval(from, to)
}

internal const val MAX_STAY_DAYS = 366L
