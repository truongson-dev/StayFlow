package com.diid.stayflow.booking.application.port.outbound

import com.diid.stayflow.booking.application.command.BookingActor
import com.diid.stayflow.booking.domain.model.BookableRoom
import com.diid.stayflow.booking.domain.model.BookableRoomType
import com.diid.stayflow.booking.domain.model.BookingAccommodation
import com.diid.stayflow.booking.domain.model.BookingActorRef
import com.diid.stayflow.booking.domain.model.BookingHoldPolicy
import com.diid.stayflow.booking.domain.model.PricedDate
import com.diid.stayflow.booking.domain.model.RoomOutOfOrder
import com.diid.stayflow.booking.domain.model.StayWindow
import java.time.Instant

/** REQUIRED propagation: a booking write and the pricing, billing and guest steps it calls commit together. */
interface BookingUnitOfWork {
    fun <T> execute(block: () -> T): T
}

fun interface BookingIdentity {
    fun current(): BookingActor
}

interface BookingAuthorization {
    /** Permission and accommodation scope; throws BOOKING_UNAUTHENTICATED/FORBIDDEN/NOT_FOUND. */
    fun require(
        actor: BookingActor,
        accommodationId: String,
        permission: String,
    )

    /** Whether [actor] holds [permission] in the accommodation; a refusal is `false`, never an error. */
    fun allows(
        actor: BookingActor,
        accommodationId: String,
        permission: String,
    ): Boolean
}

fun interface BookingAccommodations {
    fun read(accommodationId: String): BookingAccommodation
}

interface BookingPolicies {
    fun hold(accommodationId: String): BookingHoldPolicy

    /** `booking.deposit`: percent of each room's room price the desk asks for; null when the hotel turned it off. */
    fun depositPercent(accommodationId: String): Int?
}

/** Property's rooms and room types of one accommodation. */
interface BookingRoomCatalog {
    /** [roomIds] null means every room. */
    fun rooms(
        accommodationId: String,
        roomIds: Set<String>?,
    ): List<BookableRoom>

    fun roomTypes(accommodationId: String): List<BookableRoomType>

    /** R5-20: out-of-order periods of the accommodation's rooms overlapping `[from, until)`, open ones included. */
    fun outOfOrder(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<RoomOutOfOrder>
}

/** Reservation stays whose access window overlaps `[from, to)`; empty [roomIds] means every room. */
fun interface BookingStayWindows {
    fun overlapping(
        accommodationId: String,
        roomIds: Set<String>,
        from: Instant,
        to: Instant,
    ): List<StayWindow>
}

data class BookingGuestName(
    val guestId: String,
    val fullName: String,
    val phone: String? = null,
    val erased: Boolean = false,
)

/** The person a closed booking's balance is owed by. */
data class BookingDebtor(
    val name: String,
    val phone: String?,
    val email: String?,
)

interface BookingGuests {
    fun validateContact(
        accommodationId: String,
        fullName: String,
        phone: String?,
        email: String?,
        source: String,
    ): String?

    fun bookingIds(
        accommodationId: String,
        guestId: String,
    ): List<String>

    /** Finds the profile by phone, then email, or creates it; returns its id. */
    fun ensure(
        accommodationId: String,
        fullName: String,
        phone: String?,
        email: String?,
        source: String,
    ): String

    /** Names of the profiles among [guestIds]; unknown ids are omitted. */
    fun names(
        accommodationId: String,
        guestIds: Collection<String>,
    ): List<BookingGuestName>

    /** Who owes for [guestId]'s booking, read from the profile; null when it no longer holds a name. */
    fun debtor(
        accommodationId: String,
        guestId: String,
    ): BookingDebtor?

    /**
     * Checked-in names of the identities registered to [bookingId], keyed by identity id, for occupants without a
     * profile; empty when identity protection is unavailable.
     */
    fun identityNames(
        accommodationId: String,
        bookingId: String,
    ): Map<String, String>

    /** Profiles whose name, phone, email or code contains [text]. */
    fun search(
        accommodationId: String,
        text: String,
        limit: Int,
    ): List<String>
}

/** [pricedUntil] is the check-out the room is already priced to: pricing then quotes only what comes after it. */
data class QuoteRoomRequest(
    val roomTypeId: String,
    val ratePlan: String?,
    val pricedUntil: Instant? = null,
)

/** [dates] is pricing's per-business-date breakdown; it sums to [roomTotal]. */
data class QuotedRoom(
    val roomTypeId: String,
    val ratePlan: String,
    val baseAmount: Long,
    val roomTotal: Long,
    val dates: List<PricedDate>,
)

/** [rooms] keep the order of the request; [voucherCode] is pricing's normalized code. */
data class StayQuote(
    val rooms: List<QuotedRoom>,
    val subtotal: Long,
    val discount: Long,
    val voucherCode: String?,
)

interface BookingPricing {
    /** Pricing failures keep their `PRICING_*` code (e.g. `PRICING_RATE_MISSING`, `PRICING_VOUCHER_EXPIRED`). */
    fun quote(
        accommodationId: String,
        checkIn: Instant,
        checkOut: Instant,
        rooms: List<QuoteRoomRequest>,
        voucherCode: String?,
        bookingId: String?,
        givenUp: Long = 0,
    ): StayQuote

    /**
     * Locks and re-validates the voucher, records (or swaps) the booking's redemption; returns the discount. [givenUp] is
     * the room price that left with this change, negative when a room came back: the voucher keeps seeing the order as it
     * was and what left takes its share of the discount with it.
     */
    fun redeem(
        accommodationId: String,
        bookingId: String,
        code: String,
        subtotal: Long,
        givenUp: Long = 0,
    ): Long

    fun release(
        accommodationId: String,
        bookingId: String,
    )
}

data class RoomCharge(
    val bookingRoomId: String,
    val description: String,
    val amount: Long,
)

data class FolioSummary(
    val folioId: String,
    val status: String,
    val vat: Long,
    val total: Long,
    val paid: Long,
    val balance: Long,
)

/** [kept] is the money paid that became fee lines; a positive [balance] is what the booking still owes. */
data class CancelledFolio(
    val kept: Long,
    val balance: Long,
)

/** Billing's folio of the booking; failures keep their `BILLING_*` code. */
interface BookingFolios {
    fun previewRoomCharges(
        accommodationId: String,
        bookingId: String,
        rooms: List<RoomCharge>,
        discount: Long,
        cancellationFees: List<RoomCharge>,
    ): FolioSummary

    fun open(
        accommodationId: String,
        bookingId: String,
    )

    /** Replaces the ROOM and DISCOUNT lines (fix D1/D2); [discount] is positive or 0. */
    fun replaceRoomCharges(
        accommodationId: String,
        bookingId: String,
        rooms: List<RoomCharge>,
        discount: Long,
        discountDescription: String?,
    )

    /**
     * Drops the stay's ROOM and DISCOUNT lines. With [keepPaid] the money paid beyond the lines left becomes
     * CANCELLATION_FEE lines, one per room by room price.
     */
    fun cancel(
        accommodationId: String,
        bookingId: String,
        keepPaid: Boolean,
        feeDescription: String,
        actor: BookingActorRef?,
    ): CancelledFolio

    /** Moves the [owed] balance a closed booking left on its folio to a receivable of [debtor]. */
    fun transferOwed(
        accommodationId: String,
        bookingId: String,
        owed: Long,
        debtor: BookingDebtor,
        actor: BookingActorRef?,
    )

    /** The money paid each of [rooms] (room id to price) leaves behind while [remaining] worth of rooms stay. */
    fun roomFees(
        accommodationId: String,
        bookingId: String,
        rooms: Map<String, Long>,
        remaining: Long,
    ): Map<String, Long>

    /** The money one room the booking gave up leaves behind, once per room (CANCELLATION_FEE line). */
    fun postRoomFee(
        accommodationId: String,
        bookingId: String,
        bookingRoomId: String,
        fee: Long,
        description: String,
        actor: BookingActorRef?,
    )

    /**
     * A reinstated no-show posted at [noShowAt]: the money it kept for [bookingRoomIds] and the booking as a whole, and
     * the legacy waivers written since, leave the folio, which opens again if the no-show closed it. Returns the amount
     * taken off, net of those waivers.
     */
    fun reinstate(
        accommodationId: String,
        bookingId: String,
        bookingRoomIds: Set<String>,
        noShowAt: Instant,
        actor: BookingActorRef,
    ): Long

    /**
     * B79: one no-show room of an in-house booking is reinstated, so the money it kept leaves the open folio (legacy
     * waivers credit no more than the fees left). Returns the amount taken off, net of what was already waived.
     */
    fun reinstateRoom(
        accommodationId: String,
        bookingId: String,
        bookingRoomId: String,
        noShowAt: Instant,
        actor: BookingActorRef,
    ): Long

    /** The folio inside the booking transaction (checkout, jobs); every booking has one. */
    fun current(
        accommodationId: String,
        bookingId: String,
        lock: Boolean = false,
    ): FolioSummary

    /** Null when the booking has no folio. */
    fun summary(
        accommodationId: String,
        bookingId: String,
    ): FolioSummary?
}

/** Transaction-scoped mutual exclusion per accommodation and key (rooms, code counters). */
fun interface BookingLocks {
    fun acquire(
        accommodationId: String,
        key: String,
    )
}

fun interface BookingJobFailures {
    /** Logs the booking id and failure type only; never personal data. */
    fun report(
        job: String,
        bookingId: String,
        failure: Exception,
    )
}
