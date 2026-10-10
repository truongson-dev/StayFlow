package com.diid.stayflow.booking.application.port.outbound

import com.diid.stayflow.booking.domain.model.BookingActorRef
import com.diid.stayflow.booking.domain.model.BookingOccupant
import com.diid.stayflow.booking.domain.model.ExtraVat
import com.diid.stayflow.booking.domain.model.InspectionOutcome
import com.diid.stayflow.booking.domain.service.EarlyCheckInQuote
import java.time.Instant
import java.time.LocalDate
// Ports of the stay part of booking (check-in, in-house edits, checkout). Every call joins the booking transaction
// and keeps the provider's public failure code (e.g. `RESERVATION_*`, `GUEST_*`, `BILLING_*`, `PRICING_*`).

/** The guest's credential of a new stay, as reservation issues it for `POST .../reservations`. */
class StayCredential(
    val accessToken: String,
    val expiresAt: Instant,
    val guestUrl: String,
    val reservationId: String,
)

class RegisteredStay(
    val reservationId: String,
    val credential: StayCredential,
)

/** Reservation's operational stay of a checked-in booking room: room OCCUPIED, guest QR, cleaning on close. */
interface BookingStays {
    fun register(
        accommodationId: String,
        roomId: String,
        startsAt: Instant,
        expiresAt: Instant,
        // The booking's room row: a booking's stay is that row, activated, never a second stay (T11).
        reservationId: String,
    ): RegisteredStay

    fun extend(
        accommodationId: String,
        reservationId: String,
        expiresAt: Instant,
    )

    /** Room DIRTY and one cleaning task; closing a closed stay is a no-op. */
    fun close(
        accommodationId: String,
        reservationId: String,
        closedAt: Instant,
    )

    /** Room move: the old room DIRTY with one cleaning task, the stay (guest QR included) continues OCCUPIED in [roomId]. */
    fun move(
        accommodationId: String,
        reservationId: String,
        roomId: String,
    )

    /**
     * Reverse Check In by [actor]: the stay ends like a checkout (its open tasks withdrawn by [actor]) and the room it
     * occupies is given back, DIRTY with one cleaning task when [dirty] (the guest used it), otherwise READY again;
     * answers how many tasks were withdrawn. The caller then turns the stay back into its booking row.
     */
    fun reverse(
        accommodationId: String,
        reservationId: String,
        dirty: Boolean,
        actor: BookingActorRef,
    ): Int
}

/** Einvoice: the booking has an invoice past its draft that is not cancelled (an issued or issuing invoice). */
fun interface BookingEinvoices {
    fun issued(
        accommodationId: String,
        bookingId: String,
    ): Boolean
}

/**
 * Billing's side of a reversed check-in: [postedCharges] lines and [payments] money moves written since the check-in
 * stop it (nothing changed); otherwise [reversedEarlyCheckIn] is the room's early check-in surcharge (gross) taken off.
 */
data class CheckInReversalCharges(
    val postedCharges: Int,
    val payments: Int,
    val reversedEarlyCheckIn: Long,
) {
    val blocked get() = postedCharges > 0 || payments > 0
}

/** Personal data of one person checking in; it passes through to guest and is never stored or logged by booking. */
data class StayPersonData(
    val fullName: String?,
    val dateOfBirth: String?,
    val documentType: String?,
    val documentNumber: String?,
    val phone: String?,
    val email: String?,
    val address: String?,
    val relation: String?,
    val gender: String?,
    val nationality: String?,
    val stayPurpose: String? = null,
    val stayPurposeDetail: String? = null,
)

/**
 * [role] `REPRESENTATIVE` or `MEMBER`; [identityId] reuses a declared identity; [ageGroup] `ADULT` or `CHILD` as typed by
 * the desk, which Guest checks against the birth date, null for a declared identity.
 */
data class StayPerson(
    val role: String,
    val person: StayPersonData,
    val identityId: String?,
    val guestId: String?,
    val ageGroup: String?,
)

/** [ageGroup] `ADULT` or `CHILD` from the person's birth date on the check-in day (CI-02). */
data class StayIdentity(
    val identityId: String,
    val guestId: String?,
    val ageGroup: String,
)

/** A person declared in a check-in group; [person] is null once the identity was purged. */
data class DeclaredPerson(
    val identityId: String,
    val guestId: String?,
    val role: String,
    val ageGroup: String,
    val gender: String?,
    val nationality: String?,
    val person: StayPersonData?,
)

/** [status] `SUBMITTED`, `USED` or `EXPIRED`. */
data class DeclaredGroup(
    val groupId: String,
    val status: String,
    val expiresAt: Instant,
    val people: List<DeclaredPerson>,
    /** When the guest declared, when the desk first opened the declaration and first corrected a person of it. */
    val createdAt: Instant? = null,
    val deskOpenedAt: Instant? = null,
    val correctedAt: Instant? = null,
    /** How the group said it pays, read by the first check-in. */
    val paymentMode: String? = null,
) {
    /** Submitted declarations remain readable until expiry; Guest rejects an already assigned person. */
    fun usable(now: Instant): Boolean = (status == "SUBMITTED" || status == "USED") && expiresAt.isAfter(now)
}

/** Guest's identities of a stay. */
interface BookingStayGuests {
    fun occupants(
        accommodationId: String,
        bookingId: String,
    ): List<BookingOccupant>

    /** The occupants of every booking in [bookingIds], read at once for a page or a tape chart window. */
    fun occupants(
        accommodationId: String,
        bookingIds: Collection<String>,
    ): List<BookingOccupant>

    fun assign(
        accommodationId: String,
        bookingId: String,
        reservationId: String,
        identityIds: List<String>,
    )

    fun scheduleReservationPurge(
        accommodationId: String,
        reservationId: String,
        bookerGuestId: String? = null,
    )

    /** Reverse Check In: the stay's people stay on the booking without a room, so a new check-in can seat them. */
    fun release(
        accommodationId: String,
        reservationId: String,
    )

    /** Result `i` belongs to `people[i]`; people sharing a document share one identity. */
    fun register(
        accommodationId: String,
        bookingId: String,
        people: List<StayPerson>,
    ): List<StayIdentity>

    /** The declaration identified by [code]; null when no group has this code. */
    fun declaredGroups(
        accommodationId: String,
        code: String,
    ): List<DeclaredGroup>?

    /** Guest marks the group used once every remaining person belongs to a reservation. */
    fun markGroupUsed(
        accommodationId: String,
        groupId: String,
    )

    /** Starts the retention of a booking closed at [closedAt] by checkout, cancel, hold expiry or no-show. */
    fun schedulePurge(
        accommodationId: String,
        bookingId: String,
        closedAt: Instant,
        bookerGuestId: String? = null,
    )

    /** Guest profile of the primary occupant by phone, then email, or a new one; errors name [field]'s children. */
    fun ensureProfile(
        accommodationId: String,
        fullName: String,
        phone: String?,
        email: String?,
        nationality: String?,
        source: String,
        field: String,
    ): String
}

/**
 * Pricing's `stay.surcharge` quote: [tier] as pricing names it, [amount] in VND. A nightly stay left on past the booked
 * check-out owes [overdueNights] whole nights counted from [scheduledCheckOut]; [tier], [amount] and [overMinutes] then
 * describe only the lateness left after those nights.
 */
data class SurchargeQuote(
    val tier: String,
    val amount: Long,
    val autoApplyToFolio: Boolean,
    val scheduledCheckOut: Instant,
    val overdueNights: Int = 0,
    val overMinutes: Long = 0,
)

interface BookingSurcharges {
    /**
     * [roomTypeId] and [ratePlan] are the room checking in: a DAY stay runs from the standard check-in time of its
     * arrival's business date, an HOUR package buys extra hours capped at the package booked up to [scheduledCheckOut].
     */
    fun earlyCheckIn(
        accommodationId: String,
        scheduledCheckIn: Instant,
        scheduledCheckOut: Instant,
        actualCheckIn: Instant,
        roomTypeId: String,
        ratePlan: String,
    ): EarlyCheckInQuote

    /**
     * [roomTypeIds] lists one entry per room and [ratePlans] their plans, in the same order; the checkout quotes each room
     * alone, so every room is capped at its own night. [departureDate]
     * is the date rooms leave before the booked one (B74): DAY rooms then count from the standard check-out time of it.
     */
    fun lateCheckOut(
        accommodationId: String,
        scheduledCheckOut: Instant,
        actualCheckOut: Instant,
        roomTypeIds: List<String>,
        ratePlans: List<String>,
        departureDate: LocalDate? = null,
    ): SurchargeQuote
}

/** One checkout EXTRA line, priced before VAT; [vat] picks its rate (CO-02). */
data class CheckoutExtra(
    val description: String,
    val quantity: Int,
    val unitAmount: Long,
    val vat: ExtraVat = ExtraVat.HOTEL_RATE,
    /** The room that consumed it; billing refuses a booking with several rooms when it is absent. */
    val bookingRoomId: String? = null,
)

/** The late check-out surcharge of one booking room at the booking checkout (SURCHARGE `LATE_CHECK_OUT` / [bookingRoomId]). */
data class CheckoutLateSurcharge(
    val bookingRoomId: String,
    val amount: Long,
)

/** Billing's stay lines and the checkout close of the folio. */
interface BookingStayCharges {
    /** Cuts the group's folio into the chosen shape; called once, by the first room check-in. [rooms] are its live rooms in order. */
    fun splitFolio(
        accommodationId: String,
        bookingId: String,
        mode: String?,
        rooms: List<String>,
    )

    /** Undoes [splitFolio] when the only check-in is reversed. */
    fun mergeFolios(
        accommodationId: String,
        bookingId: String,
    )

    /** One SURCHARGE line per booking room (ref `EARLY_CHECK_IN` / [bookingRoomId], B78); a repeat keeps the first line. */
    fun postEarlyCheckIn(
        accommodationId: String,
        bookingId: String,
        bookingRoomId: String,
        amount: Long,
        description: String,
        actor: BookingActorRef?,
    )

    /** Replaces the checkout EXTRA lines and the late check-out surcharges, one line per booking room in [lateSurcharges]. */
    fun replaceCheckoutCharges(
        accommodationId: String,
        bookingId: String,
        extras: List<CheckoutExtra>,
        lateSurcharges: List<CheckoutLateSurcharge>,
        lateSurchargeDescription: String,
        actor: BookingActorRef?,
    ): FolioSummary

    /** CO-08: replaces the late check-out surcharges alone, one line per booking room; the EXTRA lines stay. */
    fun replaceLateSurcharges(
        accommodationId: String,
        bookingId: String,
        lateSurcharges: List<CheckoutLateSurcharge>,
        lateSurchargeDescription: String,
        actor: BookingActorRef?,
    ): FolioSummary

    /** How many checkout EXTRA lines (ref `CHECKOUT_EXTRA`) the booking's folio holds; 0 without a folio. */
    fun checkoutExtras(
        accommodationId: String,
        bookingId: String,
    ): Int

    /**
     * B73 cancelled checkout: drops the late check-out surcharges; the recorded EXTRA lines stay on the folio as ordinary
     * lines, so a later checkout records its own charges without replacing them.
     */
    fun releaseCheckoutCharges(
        accommodationId: String,
        bookingId: String,
        actor: BookingActorRef?,
    ): FolioSummary

    /** B74 late check-out surcharge of one room leaving alone: one SURCHARGE line per booking room; a repeat keeps the first. */
    fun postRoomLateCheckOut(
        accommodationId: String,
        bookingId: String,
        bookingRoomId: String,
        amount: Long,
        description: String,
        actor: BookingActorRef?,
    )

    /**
     * Reverse Check In of [bookingRoomId], checked in at [checkedInAt], under the folio lock: anything posted or paid since
     * stops it; otherwise the room's own early check-in surcharge leaves the folio.
     */
    fun reverseCheckIn(
        accommodationId: String,
        bookingId: String,
        bookingRoomId: String,
        checkedInAt: Instant,
        actor: BookingActorRef?,
    ): CheckInReversalCharges

    /**
     * CO-04: the EXTRA lines of one room leaving alone, each with its VAT, as `ROOM_CHECKOUT_EXTRA` / `bookingRoomId:n`
     * (n from 1); a repeat keeps the lines already posted. The booking checkout's `charges` never replace them.
     */
    fun postRoomExtras(
        accommodationId: String,
        bookingId: String,
        bookingRoomId: String,
        extras: List<CheckoutExtra>,
        actor: BookingActorRef?,
    )

    /**
     * Closes the folio under its lock when settled (`balance = 0`) and leaves it open otherwise; returns the balance
     * seen under that lock. A repeat is a no-op.
     */
    fun close(
        accommodationId: String,
        bookingId: String,
    ): Long
}

/** Task's checkout inspection of one in-house room. */
interface BookingInspections {
    fun forReservations(
        accommodationId: String,
        reservationIds: Set<String>,
    ): Map<String, InspectionOutcome>

    /**
     * Idempotent per reservation; a cancelled inspection is replaced by a new task, which reports into [process], the
     * room's checkout case, when one is open (BPMN-04). Returns the task id.
     */
    fun create(
        accommodationId: String,
        roomId: String,
        reservationId: String,
        content: String,
        process: CheckoutProcessLink? = null,
    ): String

    /** Unknown task ids are absent. */
    fun outcomes(
        accommodationId: String,
        taskIds: Collection<String>,
    ): List<InspectionOutcome>

    /**
     * B73 cancelled checkout: the inspections of [reservationIds] not yet completed are cancelled by reception, completed
     * ones stay. Returns how many were cancelled.
     */
    fun cancel(
        accommodationId: String,
        reservationIds: Collection<String>,
        actor: BookingActorRef,
    ): Int
}

/**
 * Persist the intent with checkout; the immediate attempt runs after commit and has a durable retry fallback.
 */
interface CheckoutInvoiceDrafts {
    fun enqueue(
        accommodationId: String,
        bookingId: String,
        buyerName: String?,
    )

    fun requestDraft(
        accommodationId: String,
        bookingId: String,
        buyerName: String?,
    )
}

/** Cash a housekeeper collected for a guest order of the booking and still holds; [staffName] is null for one who is gone. */
data class PendingGuestCash(
    val staffName: String?,
    val amount: Long,
)

/**
 * Inventory's guest orders whose cash housekeepers have not handed to reception; [reservationId] narrows them to the
 * orders of one stay (B81). Joins the checkout transaction.
 */
fun interface BookingGuestCash {
    fun pending(
        accommodationId: String,
        bookingId: String?,
        reservationId: String?,
    ): List<PendingGuestCash>
}

/**
 * Inventory's orders of the booking not yet served nor cancelled, by order code oldest first; [reservationId] narrows them
 * to the guest orders of one stay (B81). Joins the checkout transaction.
 */
fun interface BookingOpenOrders {
    fun codes(
        accommodationId: String,
        bookingId: String?,
        reservationId: String?,
    ): List<String>
}

/** Staff's active members on shift now. */
fun interface BookingOnShiftStaff {
    fun ids(
        accommodationId: String,
        now: Instant,
    ): Set<String>
}

/** Authorization's staff whose effective access holds [permissionCode]. */
fun interface BookingPermissionHolders {
    fun ids(
        accommodationId: String,
        permissionCode: String,
    ): Set<String>
}

/**
 * The guest QR of a stay a staff member just checked in, for that member's own mobile app to hand over; idempotent per
 * [eventId]. It carries ids and display text only, never the guest credential: the app issues the QR with its session.
 */
data class GuestQrNotice(
    val accommodationId: String,
    val eventId: String,
    val staffId: String,
    val reservationId: String,
    val bookingId: String?,
    val roomCode: String,
    val guestName: String?,
    val expiresAt: Instant,
)

/** Notification's inbox and push for [GuestQrNotice]; it joins the check-in transaction, so a rollback sends nothing. */
fun interface GuestQrNotifier {
    fun notify(notice: GuestQrNotice)
}

/**
 * Every [GuestQrNotice] of the stay is resolved and its pending push cancelled when the stay ends (checkout or Reverse
 * Check In) or leaves its room (B39), so no phone pops the QR of a guest who left (CI-08); joins the transaction.
 */
fun interface GuestQrWithdrawals {
    fun withdraw(
        accommodationId: String,
        reservationId: String,
    )
}

/** Staff's members among [staffIds] whose profile is active, on or off shift. */
fun interface BookingActiveStaff {
    fun ids(
        accommodationId: String,
        staffIds: Set<String>,
    ): Set<String>
}

/**
 * A guest's checkout request for the desk inbox; idempotent per [eventId] and recipient. [bookingRoomId] names the one
 * room that asked to leave alone (B73), so the desk opens the booking where that room's actions live (B98); it is null
 * for the whole booking.
 */
data class CheckoutRequestNotice(
    val accommodationId: String,
    val eventId: String,
    val staffIds: Set<String>,
    val bookingId: String?,
    val bookingCode: String,
    val roomCodes: List<String>,
    val expiresAt: Instant,
    val bookingRoomId: String? = null,
    val reservationId: String? = null,
)

/**
 * Notification's inbox and push for a guest checkout request, sent after the request commits. It never joins the
 * checkout transaction and its failure never fails the guest request.
 */
fun interface CheckoutRequestNotifier {
    fun notify(notice: CheckoutRequestNotice)
}
