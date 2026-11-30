package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.BookingFolios
import com.diid.stayflow.booking.application.port.outbound.BookingGuests
import com.diid.stayflow.booking.application.port.outbound.BookingInspections
import com.diid.stayflow.booking.application.port.outbound.BookingJobFailures
import com.diid.stayflow.booking.application.port.outbound.BookingProcessCapture
import com.diid.stayflow.booking.application.port.outbound.BookingStayCharges
import com.diid.stayflow.booking.application.port.outbound.BookingStayGuests
import com.diid.stayflow.booking.application.port.outbound.BookingStays
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.CheckoutExtra
import com.diid.stayflow.booking.application.port.outbound.CheckoutFact
import com.diid.stayflow.booking.application.port.outbound.CheckoutFactKind
import com.diid.stayflow.booking.application.port.outbound.CheckoutInvoiceDrafts
import com.diid.stayflow.booking.application.port.outbound.CheckoutLateSurcharge
import com.diid.stayflow.booking.application.port.outbound.CheckoutOpener
import com.diid.stayflow.booking.application.port.outbound.CheckoutProcessLink
import com.diid.stayflow.booking.application.port.outbound.CheckoutRoomFact
import com.diid.stayflow.booking.application.result.BookingFolioResult
import com.diid.stayflow.booking.application.result.CheckoutResult
import com.diid.stayflow.booking.application.result.CheckoutWorkflowResult
import com.diid.stayflow.booking.application.result.EarlyDepartureResult
import com.diid.stayflow.booking.application.result.LateSurchargeResult
import com.diid.stayflow.booking.application.result.OverdueNightResult
import com.diid.stayflow.booking.application.result.OverdueStayResult
import com.diid.stayflow.booking.application.result.RoomLateSurchargeResult
import com.diid.stayflow.booking.domain.exception.BookingFailure
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.forbidden
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingCheckout
import com.diid.stayflow.booking.domain.model.BookingHistoryAction
import com.diid.stayflow.booking.domain.model.BookingRoom
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.model.CheckoutTrigger
import com.diid.stayflow.booking.domain.model.InspectionStatus
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.service.DepartureChange
import com.diid.stayflow.booking.domain.service.EarlyDepartureRule
import com.diid.stayflow.booking.domain.service.LateCheckOutQuote
import com.diid.stayflow.booking.domain.service.LateSurchargeRule
import com.diid.stayflow.booking.domain.service.OverdueStay
import java.time.Instant
import java.util.UUID

/** The steps after initiate; [FINALIZE] also checks the booking out. */
enum class CheckoutStep(
    val value: String,
) {
    INSPECTION_REQUESTED("inspection_requested"),
    INSPECTION_SKIPPED("inspection_skipped"),
    CHARGES("charges"),
    INVOICE_PRINTED("invoice_printed"),
    KEY_RETURNED("key_returned"),
    FINALIZE("finalize"),
}

/**
 * Contract 03 §3 checkout (Q15), shared by the reception endpoints and the guest request:
 *
 * ```text
 * initiate ─► inspection tasks (only when the desk sends the rooms) ─► charges* ─► invoice-printed? ─► key-returned (balance ≤ 0) ─► finalize
 *                                                                                                       │ after commit
 *                                                                                  einvoice draft ◄─────┘ (never fails it)
 * ```
 *
 * Every step locks the booking, then its workflow; a step already done returns the current state, a finalized
 * workflow answers every step unchanged. Whether the rooms are inspected is the desk's choice ([requestInspection] or
 * [skipInspection]), never a policy: only a sent inspection holds the workflow, and its completion is read from task on
 * each step. Before finalize the desk may cancel the workflow (B73, [cancel]); the guests then stay on as before initiate.
 */
class CheckoutFlow(
    private val work: BookingUnitOfWork,
    private val bookings: BookingRepository,
    private val desk: BookingDesk,
    private val inspections: BookingInspections,
    private val charges: BookingStayCharges,
    private val folios: BookingFolios,
    private val stays: BookingStays,
    private val guests: BookingStayGuests,
    private val profiles: BookingGuests,
    private val drafts: CheckoutInvoiceDrafts,
    private val failures: BookingJobFailures,
    private val guards: CheckoutGuards,
    private val access: BookingAccess,
    private val departure: StayDeparture,
    private val process: BookingProcessCapture,
    private val reservationIntents: com.diid.stayflow.booking.domain.port.outbound.ReservationCheckoutIntents,
) {
    /** Legacy and canonical entry points serialize on the booking lock and cannot open competing departures. */
    fun requireNoReservationCheckout(
        accommodationId: String,
        rows: List<BookingRoom>,
    ) {
        rows.firstOrNull { reservationIntents.find(accommodationId, it.id)?.active == true }?.let { row ->
            conflict(
                "Continue or cancel the reservation checkout already in progress",
                "RESERVATION_CHECKOUT_STARTED",
                mapOf("reservationId" to row.id),
            )
        }
    }

    /**
     * Workflow, the late check-out surcharge and the early-departure re-pricing if the rooms in house left now, the folio
     * and whether it is settled; writes nothing. A caller without `billing.folio.read` gets no folio and no surcharge
     * or room amounts (decision I9).
     */
    fun read(
        scope: BookingScope,
        bookingId: String,
    ): CheckoutResult {
        val core =
            work.execute {
                val booking = bookings.find(scope.id, bookingId) ?: missing()
                val checkout = bookings.findCheckout(scope.id, booking.id)?.let { progress(scope, it) }
                val inHouse = bookings.rooms(scope.id, listOf(booking.id)).filter { it.status == BookingRoomStatus.IN_HOUSE }
                val staying = booking.status == BookingStatus.CHECKED_IN && inHouse.isNotEmpty()
                val late =
                    if (staying) {
                        val quotes = departure.lateQuotes(scope, booking, inHouse)
                        lateSurcharge(quotes, departure.overdue(scope, booking, quotes), scope.now)
                    } else {
                        null
                    }
                val early =
                    if (staying) {
                        departure.preview(scope, booking, inHouse).takeIf { it.changed }?.let {
                            EarlyDepartureResult(it.departureDate, it.nights, it.roomTotal, it.adjustedRoomTotal)
                        }
                    } else {
                        null
                    }
                CheckoutResult(booking.id, booking.status.name, checkout?.result(), late, null, false, early)
            }
        val summary = folios.summary(scope.id, bookingId)
        val settled = summary?.balance == 0L
        if (!access.seesFolio(scope)) {
            val late =
                core.lateSurcharge?.let { quote ->
                    quote.copy(
                        amount = quote.amount?.takeIf { it <= 0 },
                        rooms =
                            quote.rooms.map { room ->
                                room.copy(
                                    amount = room.amount?.takeIf { it <= 0 },
                                    overdue =
                                        room.overdue?.let { overdue ->
                                            overdue.copy(lateAmount = null, nights = overdue.nights.map { it.copy(amount = null) })
                                        },
                                )
                            },
                    )
                }
            val early = core.earlyDeparture?.copy(roomTotal = null, adjustedRoomTotal = null)
            return core.copy(lateSurcharge = late, settled = settled, earlyDeparture = early)
        }
        val folio = summary?.let { BookingFolioResult(it.folioId, it.status, it.vat, it.total, it.paid, it.balance) }
        return core.copy(folio = folio, settled = settled)
    }

    /**
     * Starts the workflow of a CHECKED_IN booking once no row is PENDING (it must check in or be removed first, refused
     * with `reason` `ROOM_PENDING`, the first such `bookingRoomId` and the `pendingRooms` count). The workflow starts
     * undecided about the inspection: no task is created. A repeat returns the workflow and recreates the tasks of a sent
     * inspection that were cancelled.
     */
    fun initiate(
        scope: BookingScope,
        bookingId: String,
        trigger: CheckoutTrigger,
    ): CheckoutResult {
        work.execute {
            val booking = bookings.find(scope.id, bookingId, lock = true) ?: missing()
            val existing = bookings.findCheckout(scope.id, booking.id, lock = true)
            if (existing?.finalized == true) return@execute
            booking.requireStatus(BookingStatus.CHECKED_IN)
            val rows = bookings.rooms(scope.id, listOf(booking.id))
            requireNoReservationCheckout(scope.id, rows)
            val pending = rows.filter { it.status == BookingRoomStatus.PENDING }
            pending.firstOrNull()?.let {
                conflict(
                    "Every room must be checked in or removed before checkout",
                    "BOOKING_INVALID_STATE",
                    mapOf(
                        "status" to it.status.name,
                        "reason" to ROOM_PENDING,
                        "bookingRoomId" to it.id,
                        "pendingRooms" to pending.size,
                    ),
                )
            }
            val inHouse = rows.filter { it.status == BookingRoomStatus.IN_HOUSE }
            if (existing == null) {
                val opener = if (trigger == CheckoutTrigger.GUEST) CheckoutOpener.GUEST else CheckoutOpener.RECEPTION
                capture(scope, booking.id, CheckoutFactKind.OPENED, inHouse, inHouse.size) { it.copy(opener = opener) }
                val started = BookingCheckout.start(UUID.randomUUID().toString(), booking, trigger, scope.actorId(), scope.now)
                bookings.insertCheckout(started)
                desk.record(scope, booking, BookingHistoryAction.CHECKOUT_STARTED, mapOf("trigger" to trigger.name))
                return@execute
            }
            val synced = progress(scope, existing)
            val renewed =
                if (synced.inspected) synced else synced.withInspectionTasks(renewTasks(scope, booking.id, synced, inHouse), scope.now)
            if (renewed != existing) bookings.updateCheckout(renewed)
        }
        return read(scope, bookingId)
    }

    /**
     * B73 guest request of one room while other rooms of the booking stay in house, as innRoad checks out rooms of a
     * multi-room reservation one by one: only [row] is asked to leave. Under the booking lock:
     *
     * ```text
     * workflow already started, or no other room in house ─► null: the whole booking checks out (initiate GUEST)
     * room already asked ─► its first request, unchanged
     * otherwise ─► row checkout_requested_at = now ─► history room_checkout_requested; the desk then checks the room out
     *   alone (B40) or cancels (B73). The inspection waits for the desk to send the room (its stay's checkout screen).
     * ```
     */
    fun requestRoom(
        scope: BookingScope,
        row: BookingRoom,
        opener: CheckoutOpener = CheckoutOpener.GUEST,
    ): RoomCheckoutRequest? =
        work.execute {
            val booking = bookings.find(scope.id, row.bookingId, lock = true) ?: missing()
            booking.requireStatus(BookingStatus.CHECKED_IN)
            if (bookings.findCheckout(scope.id, booking.id) != null) return@execute null
            val rows = bookings.rooms(scope.id, listOf(booking.id))
            requireNoReservationCheckout(scope.id, rows)
            val current = rows.firstOrNull { it.id == row.id } ?: missing("Booking room not found")
            current.requireInHouse()
            if (rows.none { it.id != current.id && it.status == BookingRoomStatus.IN_HOUSE }) return@execute null
            current.checkoutRequestedAt?.let { return@execute RoomCheckoutRequest(it, created = false) }
            val requested = current.checkoutRequested(scope.now)
            bookings.updateRoom(requested)
            capture(scope, booking.id, CheckoutFactKind.OPENED, listOf(requested)) { it.copy(opener = opener) }
            desk.record(
                scope,
                booking,
                BookingHistoryAction.ROOM_CHECKOUT_REQUESTED,
                mapOf(
                    "bookingRoomId" to requested.id,
                    "roomId" to requested.roomId,
                    "reservationId" to requested.reservationId,
                ),
            )
            RoomCheckoutRequest(scope.now, created = true)
        }

    /**
     * The desk sends every in-house room to inspection, after starting the workflow when it has not started: one task per
     * room, each reporting into its room's checkout case (a room whose reservation was inspected already reuses that
     * task). The first choice stands: nothing changes once the desk sent or skipped.
     */
    fun requestInspection(
        scope: BookingScope,
        bookingId: String,
    ): CheckoutResult {
        initiate(scope, bookingId, CheckoutTrigger.RECEPTION)
        return step(scope, bookingId, CheckoutStep.INSPECTION_REQUESTED) { booking, checkout, rows ->
            if (checkout.inspectionDecided) return@step checkout to emptyMap()
            val tasks = inspect(scope, booking.id, rows.filter { it.status == BookingRoomStatus.IN_HOUSE })
            checkout.inspectionSent(tasks, scope.now) to mapOf("inspectionTasks" to tasks.size)
        }
    }

    /**
     * The desk goes on without inspecting, after starting the workflow when it has not started. Inspection tasks still
     * open are cancelled by reception, completed ones stay (and when every task turns out completed, the inspection counts
     * as done, not skipped); nothing is recorded in the booking history. Nothing changes once the desk skipped or the
     * inspection is complete.
     */
    fun skipInspection(
        scope: BookingScope,
        bookingId: String,
    ): CheckoutResult {
        initiate(scope, bookingId, CheckoutTrigger.RECEPTION)
        return step(scope, bookingId, CheckoutStep.INSPECTION_SKIPPED, record = false) { booking, checkout, rows ->
            val skipped = checkout.inspectionSkipped(scope.now)
            if (skipped == checkout) return@step checkout to emptyMap()
            val inHouse = rows.filter { it.status == BookingRoomStatus.IN_HOUSE }
            if (checkout.inspectionRequired) {
                val actor = scope.actor ?: error("Skipping an inspection requires an actor")
                inspections.cancel(scope.id, inHouse.mapNotNull { it.reservationId }, actor)
                // A task a housekeeper completed meanwhile is not cancelled: its completed result stands, not a skip.
                val settled = progress(scope, checkout)
                if (settled.inspectionCompletedAt != null) return@step settled to emptyMap()
            }
            capture(scope, booking.id, CheckoutFactKind.INSPECTION_SKIPPED, inHouse, inHouse.size)
            skipped to emptyMap()
        }
    }

    /**
     * `charges`: EXTRA lines and the late check-out surcharges replace the previous record until the key is back. Every
     * room in house owes its own surcharge, capped at its own night, on its own folio line (Mews: a late check-out fee
     * per reservation); the desk applies or waives them as one decision, and only a caller holding
     * `billing.folio.read` may waive them (decision I9). An early departure (B30) settles the
     * in-house rooms to the nights slept and re-prices the folio's room charges once the desk confirmed the change
     * (`confirmEarlyDeparture`); the departure's economics are fixed here, like the late surcharge. The record replaces the
     * EXTRA lines already recorded, so only a caller who sees them (`billing.folio.read`) may record over them (CO-01):
     * a save never drops lines its author could not see.
     */
    fun recordCharges(
        scope: BookingScope,
        bookingId: String,
        extras: List<CheckoutExtra>,
        applyLateSurcharge: Boolean?,
        confirmEarlyDeparture: Boolean? = null,
    ): CheckoutResult =
        step(scope, bookingId, CheckoutStep.CHARGES) { booking, checkout, rows ->
            val recorded = checkout.recordCharges(scope.actorId(), scope.now)
            if (!access.seesFolio(scope) && charges.checkoutExtras(scope.id, booking.id) > 0) {
                forbidden("Recorded checkout charges are changed by a holder of billing.folio.read")
            }
            val inHouse = rows.filter { it.status == BookingRoomStatus.IN_HOUSE }
            val quotes = departure.lateQuotes(scope, booking, inHouse)
            val late =
                quotes
                    .zip(LateSurchargeRule.decide(quotes.map { it.quote }, applyLateSurcharge, access.seesFolio(scope)))
                    .filter { (_, amount) -> amount > 0 }
                    .map { (room, amount) -> CheckoutLateSurcharge(room.row.id, amount) }
            val settled = if (inHouse.isEmpty()) emptyList() else departure.settle(scope, booking, inHouse)
            val early = DepartureChange.of(scope.accommodation.today(scope.now), settled)
            EarlyDepartureRule.require(early, confirmEarlyDeparture, access.seesFolio(scope))
            val overdue = departure.overdue(scope, booking, quotes)
            val billed = departure.bill(settled, overdue, scope.now)
            val changed = billed.filter { (before, after) -> before != after }.map { it.second }
            if (changed.isNotEmpty()) {
                changed.forEach(bookings::updateRoom)
                departure.charge(scope, booking, rows, changed)
            }
            charges.replaceCheckoutCharges(scope.id, booking.id, extras, late, LATE_CHECK_OUT, scope.actor)
            capture(scope, booking.id, CheckoutFactKind.CHARGES_RECORDED, inHouse, inHouse.size) {
                it.copy(
                    lines = extras.size,
                    extrasTotal = extras.sumOf { extra -> extra.quantity * extra.unitAmount },
                    lateSurcharge = late.sumOf { surcharge -> surcharge.amount },
                )
            }
            recorded to
                mapOf(
                    "lines" to extras.size,
                    "extrasTotal" to extras.sumOf { it.quantity * it.unitAmount },
                    "lateSurcharge" to late.sumOf { it.amount },
                    "lateSurchargeRooms" to late.associate { it.bookingRoomId to it.amount },
                ) + (if (early.changed) mapOf("earlyDeparture" to early.detail()) else emptyMap()) + overdueDetail(overdue)
        }

    fun printInvoice(
        scope: BookingScope,
        bookingId: String,
    ): CheckoutResult =
        step(scope, bookingId, CheckoutStep.INVOICE_PRINTED) { _, checkout, rows ->
            val printed = checkout.printInvoice(scope.actorId(), scope.now)
            // Only the first print is a fact: a reprint keeps the first and draws nothing.
            if (checkout.invoicePrintedAt == null) {
                val inHouse = rows.filter { it.status == BookingRoomStatus.IN_HOUSE }
                capture(scope, bookingId, CheckoutFactKind.INVOICE_PRINTED, inHouse, inHouse.size) {
                    it.copy(invoicePrintedAt = printed.invoicePrintedAt)
                }
            }
            printed to emptyMap()
        }

    /**
     * `key-returned`: the guest hands the key back and leaves, so the early departure (B30) and the late check-out
     * surcharge (CO-08) are settled to this moment, not to the charges step: charges recorded on an earlier business
     * date left out a night the guest then slept, charges recorded within the grace period left out the hours the guest
     * then stayed. An early departure is refused with `BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED` until the desk confirms
     * it ([confirmEarlyDeparture]); a late surcharge quoted otherwise than when the charges were recorded is decided again
     * as at the charges step ([applyLateSurcharge], `BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED`), as ezCloud and OPERA
     * post the late check-out fee at the actual departure. Either change is committed as a `charges` step and, when it
     * leaves a balance due, the key waits for the payment (the desk sends `key-returned` again). After the key, finalize
     * changes no price: the guest is gone.
     *
     * ```text
     * confirmed early departure ─► resettle ─┐
     * late quote changed since the charges ─► requote ─┴─► balance due ─► state (pay, then key again)
     *                                                   └─► settled ─► key returned
     * ```
     */
    fun returnKey(
        scope: BookingScope,
        bookingId: String,
        confirmEarlyDeparture: Boolean? = null,
        applyLateSurcharge: Boolean? = null,
    ): CheckoutResult {
        val resettled = confirmEarlyDeparture == true && resettle(scope, bookingId)
        val requoted = requote(scope, bookingId, applyLateSurcharge)
        if (resettled || requoted) {
            val due = work.execute { folios.current(scope.id, bookingId).balance > 0 }
            if (due) return read(scope, bookingId)
        }
        return step(scope, bookingId, CheckoutStep.KEY_RETURNED) { booking, checkout, rows ->
            if (checkout.keyReturnedAt != null) return@step checkout to emptyMap()
            guards.require(scope, booking.id)
            val inHouse = rows.filter { it.status == BookingRoomStatus.IN_HOUSE }
            if (inHouse.isNotEmpty()) {
                val early = DepartureChange.of(scope.accommodation.today(scope.now), departure.settle(scope, booking, inHouse))
                EarlyDepartureRule.require(early, null, access.seesFolio(scope))
            }
            val balance = folios.current(scope.id, booking.id).balance
            val returned = checkout.returnKey(scope.actorId(), balance, scope.now)
            capture(scope, booking.id, CheckoutFactKind.KEY_RETURNED, inHouse, inHouse.size) {
                it.copy(balance = balance, invoicePrintedAt = checkout.invoicePrintedAt, keyReturnedAt = scope.now)
            }
            returned to mapOf("balance" to balance)
        }
    }

    /**
     * CO-08: the late check-out surcharge brought to the key's moment. The in-house rooms are quoted now and as of the
     * charges step; when a quote differs, the rooms' surcharges are decided again ([LateSurchargeRule], a waiver needs
     * `billing.folio.read`) and replace the recorded ones, the EXTRA lines untouched, recorded as a `charges` step. An
     * unchanged quote keeps the charges step's decision, a waiver too. False when nothing changed or the key is back.
     */
    private fun requote(
        scope: BookingScope,
        bookingId: String,
        applyLateSurcharge: Boolean?,
    ): Boolean {
        var changed = false
        step(scope, bookingId, CheckoutStep.CHARGES) { booking, checkout, rows ->
            val recordedAt = checkout.chargesRecordedAt
            val inHouse = rows.filter { it.status == BookingRoomStatus.IN_HOUSE }
            if (checkout.keyReturnedAt != null || recordedAt == null || inHouse.isEmpty()) return@step checkout to emptyMap()
            val quotes = departure.lateQuotes(scope, booking, inHouse)
            val recorded = departure.lateQuotes(BookingScope(scope.accommodation, scope.actor, recordedAt), booking, inHouse)
            if (quotes.map { it.row.id to it.quote } == recorded.map { it.row.id to it.quote }) return@step checkout to emptyMap()
            val late =
                quotes
                    .zip(LateSurchargeRule.decide(quotes.map { it.quote }, applyLateSurcharge, access.seesFolio(scope)))
                    .filter { (_, amount) -> amount > 0 }
                    .map { (room, amount) -> CheckoutLateSurcharge(room.row.id, amount) }
            charges.replaceLateSurcharges(scope.id, booking.id, late, LATE_CHECK_OUT, scope.actor)
            // The nights slept since the charges were recorded are priced like the ones before.
            val overdue = departure.overdue(scope, booking, quotes)
            val billed =
                departure
                    .bill(inHouse.map { it to it }, overdue, scope.now)
                    .filter { (before, after) -> before != after }
                    .map { it.second }
            if (billed.isNotEmpty()) {
                billed.forEach(bookings::updateRoom)
                departure.charge(scope, booking, rows, billed)
            }
            changed = true
            checkout.recordCharges(scope.actorId(), scope.now) to
                mapOf(
                    "lateSurcharge" to late.sumOf { it.amount },
                    "lateSurchargeRooms" to late.associate { it.bookingRoomId to it.amount },
                    "requotedAtKey" to true,
                ) + overdueDetail(overdue)
        }
        return changed
    }

    /**
     * The confirmed early departure brought to the key's moment: the in-house rows settle to now and the folio's room
     * charges follow, recorded as a `charges` step. False when nothing changed or the key is already back.
     */
    private fun resettle(
        scope: BookingScope,
        bookingId: String,
    ): Boolean {
        var changed = false
        step(scope, bookingId, CheckoutStep.CHARGES) { booking, checkout, rows ->
            val inHouse = rows.filter { it.status == BookingRoomStatus.IN_HOUSE }
            if (checkout.keyReturnedAt != null || checkout.chargesRecordedAt == null || inHouse.isEmpty()) {
                return@step checkout to emptyMap()
            }
            val settled = departure.settle(scope, booking, inHouse)
            val early = DepartureChange.of(scope.accommodation.today(scope.now), settled)
            if (!early.changed) return@step checkout to emptyMap()
            val updated = settled.filter { (before, after) -> before != after }.map { it.second }
            updated.forEach(bookings::updateRoom)
            departure.charge(scope, booking, rows, updated)
            changed = true
            checkout.recordCharges(scope.actorId(), scope.now) to mapOf("earlyDeparture" to early.detail())
        }
        return changed
    }

    /**
     * Closes every in-house stay (room DIRTY + one cleaning task), checks rows and booking out, closes the folio and
     * queues Guest sensitive deletion; after the commit asks einvoice for the checkout draft. Before the booked
     * check-out the booking's check-out becomes now (B30 early departure).
     */
    fun finalize(
        scope: BookingScope,
        bookingId: String,
    ): CheckoutResult {
        var finalized = false
        var buyerName: String? = null
        val result =
            step(scope, bookingId, CheckoutStep.FINALIZE) { booking, checkout, rows ->
                guards.require(scope, booking.id)
                // The folio closes first under its lock; a payment, refund or charge racing this finalize is in that
                // balance, and a refusal below rolls the close back.
                val next = checkout.finalize(scope.actorId(), charges.close(scope.id, booking.id), scope.now)
                // Carry the existing invoice's buyer fact in memory before the background worker can erase Guest sensitive data.
                buyerName =
                    profiles
                        .names(scope.id, listOf(booking.bookerGuestId))
                        .firstOrNull()
                        ?.fullName
                        ?.takeIf { it.isNotBlank() }
                val inHouse = rows.filter { it.status == BookingRoomStatus.IN_HOUSE }
                capture(scope, booking.id, CheckoutFactKind.FINALIZED, inHouse, inHouse.size) {
                    it.copy(invoicePrintedAt = checkout.invoicePrintedAt, keyReturnedAt = checkout.keyReturnedAt)
                }
                inHouse.forEach { row ->
                    stays.close(scope.id, requireNotNull(row.reservationId) { "An in-house row has a reservation" }, scope.now)
                    bookings.updateRoom(row.checkOut(scope.now))
                }
                val out = booking.checkOut(scope.now)
                desk.save(out)
                guests.schedulePurge(scope.id, booking.id, scope.now, booking.bookerGuestId)
                val early =
                    if (out.checkOutAt != booking.checkOutAt) {
                        mapOf("scheduledCheckOut" to booking.checkOutAt.toString(), "checkOut" to out.checkOutAt.toString())
                    } else {
                        emptyMap()
                    }
                desk.record(
                    scope,
                    out,
                    BookingHistoryAction.CHECKED_OUT,
                    mapOf("from" to booking.status.name, "to" to out.status.name, "rooms" to inHouse.map { it.id }) + early,
                )
                drafts.enqueue(scope.id, bookingId, buyerName)
                finalized = true
                next to emptyMap()
            }
        if (finalized) requestDraft(scope, bookingId, buyerName)
        return result
    }

    /**
     * B73 `checkout/cancel`, as OPERA and Mews undo a started check-out: the guests stay on. Under the booking lock, then
     * the workflow's:
     *
     * ```text
     * finalized ─► BOOKING_INVALID_STATE (reason CHECKOUT_FINALIZED)        nothing started ─► unchanged (a repeat)
     * workflow and/or room requests (B73 guest request of one room)
     *   ─► inspections not completed cancelled by reception, completed ones stay
     *   ─► charges recorded: late surcharge removed, extras kept on the folio as ordinary lines
     *   ─► nights the early departure dropped come back, folio room charges follow
     *   ─► workflow removed, room requests cleared ─► history checkout_cancelled
     * ```
     *
     * Cancellation closes when the key is returned; before that, the next checkout starts over from initiate.
     */
    fun cancel(
        scope: BookingScope,
        bookingId: String,
    ): CheckoutResult {
        try {
            work.execute {
                val booking = bookings.find(scope.id, bookingId, lock = true) ?: missing()
                val checkout = bookings.findCheckout(scope.id, booking.id, lock = true)
                checkout?.requireCancellable()
                booking.requireStatus(BookingStatus.CHECKED_IN)
                val rows = bookings.rooms(scope.id, listOf(booking.id))
                requireNoReservationCheckout(scope.id, rows)
                val inHouse = rows.filter { it.status == BookingRoomStatus.IN_HOUSE }
                val requested = inHouse.filter { it.checkoutRequestedAt != null }
                if (checkout == null && requested.isEmpty()) return@execute
                val actor = scope.actor ?: error("Cancelling a checkout requires an actor")
                val cancelled = inspections.cancel(scope.id, inHouse.mapNotNull { it.reservationId }, actor)
                val released = checkout?.chargesRecordedAt != null
                if (released) charges.releaseCheckoutCharges(scope.id, booking.id, actor)
                val restored = departure.restore(scope, booking, inHouse).associateBy { it.id }
                inHouse.forEach { row ->
                    val next = (restored[row.id] ?: row).checkoutRequestCancelled(scope.now)
                    if (next != row) bookings.updateRoom(next)
                }
                if (restored.isNotEmpty()) departure.charge(scope, booking, rows, restored.values.toList())
                checkout?.let { bookings.deleteCheckout(scope.id, it.id) }
                capture(scope, booking.id, CheckoutFactKind.CANCELLED, inHouse, checkout?.let { inHouse.size })
                desk.record(
                    scope,
                    booking,
                    BookingHistoryAction.CHECKOUT_CANCELLED,
                    mapOf(
                        "checkoutId" to checkout?.id,
                        "trigger" to checkout?.trigger?.name,
                        "keyReturned" to (checkout?.keyReturnedAt != null),
                        "chargesReleased" to released,
                        "inspectionTasksCancelled" to cancelled,
                        "roomRequests" to requested.map { it.id },
                        "restoredRooms" to restored.keys.toList(),
                    ),
                )
            }
        } catch (failure: BookingFailure) {
            throw unpriced(scope, failure)
        }
        return read(scope, bookingId)
    }

    /** Runs one step on the locked workflow; `booking_history` records it only when it changed something and [record] is set. */
    private fun step(
        scope: BookingScope,
        bookingId: String,
        step: CheckoutStep,
        record: Boolean = true,
        apply: (Booking, BookingCheckout, List<BookingRoom>) -> Pair<BookingCheckout, Map<String, Any?>>,
    ): CheckoutResult {
        try {
            work.execute {
                val booking = bookings.find(scope.id, bookingId, lock = true) ?: missing()
                val checkout =
                    bookings.findCheckout(scope.id, booking.id, lock = true)
                        ?: conflict(
                            "Checkout has not been initiated",
                            "BOOKING_INVALID_STATE",
                            mapOf("status" to booking.status.name, "reason" to NOT_INITIATED),
                        )
                if (checkout.finalized) return@execute
                val synced = progress(scope, checkout)
                val (next, detail) = apply(booking, synced, bookings.rooms(scope.id, listOf(booking.id)))
                if (next != checkout) bookings.updateCheckout(next)
                if (record && next != synced) {
                    desk.record(scope, booking, BookingHistoryAction.CHECKOUT_STEP, mapOf("step" to step.value) + detail)
                }
            }
        } catch (failure: BookingFailure) {
            throw unpriced(scope, failure)
        }
        return read(scope, bookingId)
    }

    /**
     * B73 `checkout/cancel?bookingRoomId=`: the desk cancels the guest checkout request of one room of a group, as Mews
     * cancels the check-out of one reservation of a group alone; the other rooms' requests stay. Under the booking lock:
     *
     * ```text
     * room not of the booking ─► BOOKING_NOT_FOUND
     * workflow finalized ─► BOOKING_INVALID_STATE (reason CHECKOUT_FINALIZED)
     * workflow started ─► BOOKING_INVALID_STATE (reason CHECKOUT_STARTED): it covers every room, cancel it instead
     * room not in house or not asked ─► unchanged (a repeat)
     * otherwise ─► the room's inspections not completed cancelled by reception ─► request cleared ─► history
     *   checkout_cancelled (bookingRoomId)
     * ```
     */
    fun cancelRoomRequest(
        scope: BookingScope,
        bookingId: String,
        bookingRoomId: String,
    ): CheckoutResult {
        try {
            work.execute {
                val booking = bookings.find(scope.id, bookingId, lock = true) ?: missing()
                val row =
                    bookings.rooms(scope.id, listOf(booking.id)).firstOrNull { it.id == bookingRoomId } ?: missing("Booking room not found")
                requireNoReservationCheckout(scope.id, listOf(row))
                val checkout = bookings.findCheckout(scope.id, booking.id, lock = true)
                if (checkout != null) {
                    conflict(
                        if (checkout.finalized) "Checkout is already finalized" else "The booking checkout covers this room",
                        "BOOKING_INVALID_STATE",
                        mapOf(
                            "status" to booking.status.name,
                            "reason" to if (checkout.finalized) FINALIZED else STARTED,
                            "bookingRoomId" to row.id,
                        ),
                    )
                }
                booking.requireStatus(BookingStatus.CHECKED_IN)
                if (row.status != BookingRoomStatus.IN_HOUSE || row.checkoutRequestedAt == null) return@execute
                val actor = scope.actor ?: error("Cancelling a checkout request requires an actor")
                val cancelled = inspections.cancel(scope.id, listOfNotNull(row.reservationId), actor)
                bookings.updateRoom(row.checkoutRequestCancelled(scope.now))
                capture(scope, booking.id, CheckoutFactKind.ROOM_REQUEST_CANCELLED, listOf(row))
                desk.record(
                    scope,
                    booking,
                    BookingHistoryAction.CHECKOUT_CANCELLED,
                    mapOf(
                        "bookingRoomId" to row.id,
                        "roomId" to row.roomId,
                        "reservationId" to row.reservationId,
                        "inspectionTasksCancelled" to cancelled,
                        "roomRequests" to listOf(row.id),
                    ),
                )
            }
        } catch (failure: BookingFailure) {
            throw unpriced(scope, failure)
        }
        return read(scope, bookingId)
    }

    /** A refusal keeps its code but drops its money param for a caller without `billing.folio.read` (decision I9). */
    private fun unpriced(
        scope: BookingScope,
        failure: BookingFailure,
    ): BookingFailure {
        val money = MONEY_PARAMS[failure.code]
        if (money == null || money !in failure.params || access.seesFolio(scope)) return failure
        return BookingFailure(failure.code, failure.kind, failure.message.orEmpty(), failure.params - money)
    }

    /** The rooms' late check-out surcharges as one quote with its per-room breakdown and the nights some owe. */
    private fun lateSurcharge(
        rooms: List<RoomLateQuote>,
        overdue: Map<String, OverdueStay>,
        now: Instant,
    ): LateSurchargeResult =
        LateCheckOutQuote.combined(rooms.map { it.quote }).let { total ->
            LateSurchargeResult(
                total.tier,
                total.amount,
                total.autoApplyToFolio,
                rooms.map { room ->
                    RoomLateSurchargeResult(
                        room.row.id,
                        room.roomCode,
                        room.quote.tier,
                        room.quote.amount,
                        overdue[room.row.id]?.let { owed ->
                            OverdueStayResult(
                                room.scheduledCheckOut,
                                now,
                                room.overMinutes,
                                room.quote.amount,
                                owed.nights.map { OverdueNightResult(it.date, it.amount) },
                            )
                        },
                    )
                },
            )
        }

    /** `booking_history.detail` column of the nights each room was charged for staying past its check-out. */
    private fun overdueDetail(overdue: Map<String, OverdueStay>): Map<String, Any?> =
        if (overdue.isEmpty()) emptyMap() else mapOf("overdueNights" to overdue.mapValues { it.value.nights.size })

    /** Records the inspection as done once task reports every inspection completed. */
    private fun progress(
        scope: BookingScope,
        checkout: BookingCheckout,
    ): BookingCheckout =
        if (checkout.inspected || checkout.finalized) {
            checkout
        } else {
            checkout.inspectionProgress(inspections.outcomes(scope.id, checkout.inspectionTaskIds), scope.now)
        }

    /** Tasks of [inHouse] again when any recorded task is cancelled or unknown; task keeps live ones (idempotent). */
    private fun renewTasks(
        scope: BookingScope,
        bookingId: String,
        checkout: BookingCheckout,
        inHouse: List<BookingRoom>,
    ): List<String> {
        val outcomes = inspections.outcomes(scope.id, checkout.inspectionTaskIds).associateBy { it.taskId }
        val lost = checkout.inspectionTaskIds.any { outcomes[it] == null || outcomes[it]?.status == InspectionStatus.CANCELLED }
        val renew = lost || checkout.inspectionTaskIds.size != inHouse.size
        return if (renew) inspect(scope, bookingId, inHouse) else checkout.inspectionTaskIds
    }

    /**
     * The rooms' inspection tasks, each reporting into its room's open checkout case (BPMN-04). A room whose reused task
     * was already completed (a checkout started again after a cancel keeps completed inspections) is drawn as inspected
     * before its case could follow it.
     */
    private fun inspect(
        scope: BookingScope,
        bookingId: String,
        inHouse: List<BookingRoom>,
    ): List<String> {
        val links = capture(scope, bookingId, CheckoutFactKind.INSPECTION_REQUESTED, inHouse).associateBy { it.bookingRoomId }
        val tasks =
            inHouse.map { row ->
                inspections.create(
                    scope.id,
                    requireNotNull(row.roomId) { "An in-house row has a room" },
                    requireNotNull(row.reservationId) { "An in-house row has a reservation" },
                    INSPECTION,
                    links[row.id],
                )
            }
        if (links.isNotEmpty()) {
            val completed =
                inspections
                    .outcomes(scope.id, tasks)
                    .filter { it.status == InspectionStatus.COMPLETED }
                    .map { it.taskId }
                    .toSet()
            val inspected = inHouse.zip(tasks).filter { (row, task) -> row.id in links && task in completed }.map { it.first }
            capture(scope, bookingId, CheckoutFactKind.INSPECTED_BEFORE, inspected, inspectionCompleted = true)
        }
        return tasks
    }

    /**
     * Draws a checkout fact of [rows] on their checkout cases (BPMN-04), in this transaction; [bookingRooms] is set for
     * a fact about the whole booking. Answers the case of each room that has one.
     */
    private fun capture(
        scope: BookingScope,
        bookingId: String,
        kind: CheckoutFactKind,
        rows: List<BookingRoom>,
        bookingRooms: Int? = null,
        inspectionCompleted: Boolean = false,
        detail: (CheckoutFact) -> CheckoutFact = { it },
    ): List<CheckoutProcessLink> {
        if (rows.isEmpty()) return emptyList()
        val rooms =
            rows.map { CheckoutRoomFact(it.id, requireNotNull(it.roomId) { "A departing row has a room" }, inspectionCompleted) }
        return process.checkout(detail(CheckoutFact(scope.id, bookingId, kind, rooms, scope.actor?.id, scope.now, bookingRooms)))
    }

    /**
     * B40: the room left alone ([CheckOutRoomService], in its transaction): its checkout case, opened now when the room
     * had none, ends; a room whose inspection was never chosen goes without one.
     */
    fun roomCheckedOut(
        scope: BookingScope,
        bookingId: String,
        row: BookingRoom,
        extras: List<CheckoutExtra>,
        lateSurcharge: Long,
    ) {
        capture(scope, bookingId, CheckoutFactKind.ROOM_CHECKED_OUT, listOf(row)) {
            it.copy(
                opener = CheckoutOpener.ROOM,
                lines = extras.size,
                extrasTotal = extras.sumOf { extra -> extra.quantity * extra.unitAmount },
                lateSurcharge = lateSurcharge,
            )
        }
    }

    private fun requestDraft(
        scope: BookingScope,
        bookingId: String,
        buyerName: String?,
    ) {
        try {
            drafts.requestDraft(scope.id, bookingId, buyerName)
        } catch (failure: RuntimeException) {
            failures.report(DRAFT_JOB, bookingId, failure)
        }
    }

    private fun BookingCheckout.result() =
        CheckoutWorkflowResult(
            id,
            trigger.name,
            initiatedAt,
            initiatedBy,
            inspectionRequired,
            inspectionTaskIds,
            inspectionCompletedAt,
            chargesRecordedAt,
            chargesRecordedBy,
            invoicePrintedAt,
            invoicePrintedBy,
            keyReturnedAt,
            keyReturnedBy,
            finalizedAt,
            finalizedBy,
            inspectionSkippedAt,
        )

    private companion object {
        const val NOT_INITIATED = "CHECKOUT_NOT_INITIATED"
        const val FINALIZED = "CHECKOUT_FINALIZED"
        const val STARTED = "CHECKOUT_STARTED"

        /** A room never checked in blocks the group checkout until it checks in or the desk removes it (policy fee). */
        const val ROOM_PENDING = "ROOM_PENDING"
        const val INSPECTION = "Kiểm tra buồng trước khi khách trả phòng."
        const val LATE_CHECK_OUT = "Phụ thu trả phòng muộn"
        const val DRAFT_JOB = "checkout-invoice-draft"

        /** The money param of each step refusal that carries one. */
        val MONEY_PARAMS =
            mapOf(
                "BOOKING_BALANCE_DUE" to "balance",
                "BOOKING_REFUND_DUE" to "balance",
                "BOOKING_CHECKOUT_CASH_PENDING" to "amount",
                "BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED" to "amount",
            )
    }
}

/** B73: when the guest asked to check out one room alone; [created] is false for a repeat of the request. */
data class RoomCheckoutRequest(
    val requestedAt: Instant,
    val created: Boolean,
)
