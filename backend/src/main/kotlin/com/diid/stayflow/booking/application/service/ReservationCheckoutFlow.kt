package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.CancelReservationCheckoutUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadCheckoutChatUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationCheckoutUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingInspections
import com.diid.stayflow.booking.application.port.outbound.BookingProcessCapture
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.CheckoutFact
import com.diid.stayflow.booking.application.port.outbound.CheckoutFactKind
import com.diid.stayflow.booking.application.port.outbound.CheckoutOpener
import com.diid.stayflow.booking.application.port.outbound.CheckoutRoomFact
import com.diid.stayflow.booking.application.port.outbound.GuestCheckoutInspection
import com.diid.stayflow.booking.application.port.outbound.ReservationBilling
import com.diid.stayflow.booking.application.result.GuestCheckoutProgressResult
import com.diid.stayflow.booking.application.result.GuestCheckoutResult
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.AdmittedStay
import com.diid.stayflow.booking.domain.model.CheckoutTrigger
import com.diid.stayflow.booking.domain.model.InspectionStatus
import com.diid.stayflow.booking.domain.model.ManagedReservation
import com.diid.stayflow.booking.domain.model.ReservationCheckoutIntent
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository
import com.diid.stayflow.booking.domain.port.outbound.ReservationCheckoutIntents
import com.diid.stayflow.booking.domain.service.ReservationCheckoutGeneration
import java.time.Instant

/**
 * Every durable milestone shares the room transaction; GET only observes, while cancellation restores the price snapshot.
 * A group admitted at an external PMS hotel follows the same steps without any price or folio (T11).
 */
class ReservationCheckoutFlow(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val desk: ManagedReservationDesk,
    private val reservations: ManagedReservationRepository,
    private val intents: ReservationCheckoutIntents,
    private val inspections: BookingInspections,
    private val billing: ReservationBilling,
    private val process: BookingProcessCapture,
    private val chat: ReadCheckoutChatUseCase,
    private val bookings: BookingRepository,
    private val roomInspection: GuestCheckoutInspection,
) : ReadReservationCheckoutUseCase,
    CancelReservationCheckoutUseCase {
    fun snapshot(
        scope: BookingScope,
        reservationId: String,
    ): ReservationCheckoutIntent? {
        val saved = intents.find(scope.id, reservationId)
        val room = bookings.findStayRoom(scope.id, reservationId)
        val requestedAt = room?.checkoutRequestedAt
        if (saved != null && (requestedAt == null || !requestedAt.isAfter(saved.requestedAt))) {
            return saved.takeUnless { it.cancelledAt != null }
        }
        if (room == null || requestedAt == null) return null
        val row = reservations.findStay(scope.id, reservationId) ?: return null
        if (bookings.findCheckout(scope.id, room.bookingId) != null) return null
        val inspection = roomInspection.read(scope.id, reservationId)
        // Preserve the original generation and task: existing chat and housekeeping evidence belong to this request.
        return ReservationCheckoutIntent(
            scope.id,
            reservationId,
            requestedAt,
            CheckoutTrigger.GUEST,
            inspection != null,
            row.price,
            inspection?.taskId,
            inspection?.completedAt,
        )
    }

    fun review(
        scope: BookingScope,
        row: AdmittedStay,
        intent: ReservationCheckoutIntent,
        note: String,
        version: Long?,
    ): ReservationCheckoutIntent {
        val next = intent.reviewed(note, version, scope.now)
        intents.save(next)
        desk.record(scope, row, "stay.checkout_reviewed", mapOf("reviewVersion" to next.reviewVersion))
        return next
    }

    /** Opens a departure attempt, undecided about the inspection: reception chooses afterwards ([requestInspection], [skipInspection]). */
    fun begin(
        scope: BookingScope,
        row: AdmittedStay,
        trigger: CheckoutTrigger,
    ): Pair<ReservationCheckoutIntent, Boolean> {
        row.requireInHouse()
        val previous = snapshot(scope, row.id) ?: intents.find(scope.id, row.id)
        previous?.takeIf { it.active }?.let { return it to false }
        val requestedAt = ReservationCheckoutGeneration.next(previous?.requestedAt, scope.now)
        val intent = ReservationCheckoutIntent(scope.id, row.id, requestedAt, trigger, false, row.price)
        capture(scope, row, CheckoutFactKind.OPENED, intent)
        intents.save(intent)
        if (trigger == CheckoutTrigger.GUEST) {
            bookings.findStayRoom(scope.id, row.id)?.let { bookings.updateRoom(it.checkoutRequested(requestedAt)) }
        }
        return intent to true
    }

    /**
     * Reception sends the room to inspection: the housekeeping task is created now and only now, reporting into the
     * room's checkout case. A task completed earlier is reused (idempotent per stay) and drawn as inspected before.
     * Unchanged once reception chose.
     */
    fun requestInspection(
        scope: BookingScope,
        row: AdmittedStay,
        intent: ReservationCheckoutIntent,
    ): ReservationCheckoutIntent {
        if (intent.inspectionDecided) return intent
        val link = capture(scope, row, CheckoutFactKind.INSPECTION_REQUESTED, intent).singleOrNull()
        val task = inspections.create(scope.id, row.roomId, row.id, "Kiểm phòng trước trả phòng", link)
        val completedAt =
            inspections
                .outcomes(scope.id, listOf(task))
                .singleOrNull()
                ?.takeIf { it.status == InspectionStatus.COMPLETED }
                ?.completedAt
        val next = intent.inspectionSent(task, completedAt)
        intents.save(next)
        if (completedAt != null) capture(scope, row, CheckoutFactKind.INSPECTED_BEFORE, next, inspectionCompleted = true)
        return next
    }

    /**
     * Reception goes on without the inspection: nothing is recorded for the guest or the desk. A sent inspection still
     * open is cancelled with it; a completed one stays and counts. Unchanged once reception chose to skip.
     */
    fun skipInspection(
        scope: BookingScope,
        row: AdmittedStay,
        intent: ReservationCheckoutIntent,
    ): ReservationCheckoutIntent {
        if (intent.inspectionSkippedAt != null) return intent
        var current = intent.inspectionTaskId?.let { inspected(scope, intent, it) } ?: intent
        if (current.inspectionCompletedAt != null) return current
        if (current.inspectionRequired) {
            inspections.cancel(scope.id, listOf(row.id), scope.author())
            // A task a housekeeper completed meanwhile is not cancelled: its completed result stands, not a skip.
            current = intent.inspectionTaskId?.let { inspected(scope, current, it) } ?: current
            if (current.inspectionCompletedAt != null) return current
        }
        val next = current.inspectionSkipped(scope.now)
        intents.save(next)
        capture(scope, row, CheckoutFactKind.INSPECTION_SKIPPED, next)
        return next
    }

    /** Syncs the sent inspection's result into the attempt; housekeeping's own steps already drew the case. */
    fun inspected(
        scope: BookingScope,
        intent: ReservationCheckoutIntent,
        taskId: String,
    ): ReservationCheckoutIntent {
        val completed =
            inspections
                .outcomes(scope.id, listOf(taskId))
                .singleOrNull()
                ?.takeIf {
                    it.status == InspectionStatus.COMPLETED
                }?.completedAt
        val next = intent.inspected(taskId, completed)
        intents.save(next)
        return next
    }

    fun priced(
        scope: BookingScope,
        row: AdmittedStay,
        intent: ReservationCheckoutIntent,
        mustSettle: Boolean,
    ): ReservationCheckoutIntent {
        val next = intent.priced(scope.now)
        intents.save(next)
        if (mustSettle) capture(scope, row, CheckoutFactKind.CHARGES_RECORDED, next)
        return next
    }

    fun finish(
        scope: BookingScope,
        row: AdmittedStay,
        intent: ReservationCheckoutIntent,
        mustSettle: Boolean,
    ) {
        val next = intent.finish(scope.now)
        intents.save(next)
        if (mustSettle) {
            capture(scope, row, CheckoutFactKind.KEY_RETURNED, next)
            capture(scope, row, CheckoutFactKind.FINALIZED, next)
        } else {
            capture(scope, row, CheckoutFactKind.ROOM_CHECKED_OUT, next)
        }
    }

    /** The desk printed the invoice of the stay's checkout: a fact of the checkout, kept nowhere but the process log. */
    fun printInvoice(
        scope: BookingScope,
        row: AdmittedStay,
        intent: ReservationCheckoutIntent,
        mustSettle: Boolean,
    ) {
        if (mustSettle) capture(scope, row, CheckoutFactKind.INVOICE_PRINTED, intent, invoicePrintedAt = scope.now)
    }

    fun guest(
        scope: BookingScope,
        reservationId: String,
    ): GuestCheckoutResult? {
        reservations.findStay(scope.id, reservationId) ?: missing("Managed reservation not found")
        val intent = snapshot(scope, reservationId) ?: return null
        val completedAt =
            intent.inspectionCompletedAt ?: intent.inspectionTaskId?.let { task ->
                inspections
                    .outcomes(scope.id, listOf(task))
                    .singleOrNull()
                    ?.takeIf { it.status == InspectionStatus.COMPLETED }
                    ?.completedAt
            }
        return GuestCheckoutResult(
            intent.requestedAt,
            intent.trigger.name,
            GuestCheckoutProgressResult(
                "ROOM",
                intent.inspectionRequired,
                completedAt,
                intent.chargesRecordedAt,
                null,
                intent.keyReturnedAt,
                intent.finalizedAt,
            ),
            chat.execute(scope.id, reservationId, intent.requestedAt),
        )
    }

    override fun read(
        accommodationId: String,
        reservationId: String,
    ): GuestCheckoutResult? =
        bookingOperation {
            val scope = access.requireDesk(accommodationId, BookingPermission.STAY_CHECK_OUT)
            work.execute { guest(scope, reservationId) }
        }

    override fun cancel(
        accommodationId: String,
        reservationId: String,
    ) = bookingOperation {
        val scope = access.requireDesk(accommodationId, BookingPermission.STAY_CHECK_OUT)
        work.execute {
            val (row, _) = desk.lockedStay(scope, reservationId)
            if (row is ManagedReservation) access.requireFolio(scope)
            val intent = snapshot(scope, row.id) ?: return@execute
            if (intent.cancelledAt != null) return@execute
            row.requireInHouse()
            if (intent.finalizedAt != null) conflict("Finalized checkout cannot be cancelled", "RESERVATION_CHECKOUT_FINALIZED")
            if (row is ManagedReservation) {
                intent.originalPrice
                    ?.takeIf { it != row.price }
                    ?.let { desk.price(scope, row.priced(it, scope.now), "Tiền phòng") }
                billing.surcharge(scope.id, row.id, 0, early = false, scope.author())
            }
            inspections.cancel(scope.id, listOf(row.id), scope.author())
            intents.save(intent.cancel(scope.now))
            bookings
                .findStayRoom(scope.id, row.id)
                ?.takeIf { it.checkoutRequestedAt == intent.requestedAt }
                ?.let { bookings.updateRoom(it.checkoutRequestCancelled(scope.now)) }
            capture(scope, row, CheckoutFactKind.ROOM_REQUEST_CANCELLED, intent)
            desk.record(scope, row, "stay.checkout_cancelled", mapOf("requestedAt" to intent.requestedAt.toString()))
        }
    }

    /**
     * Which opening of the checkout this is, as the business sees it: the guest's request; the desk checking the booking
     * out through its last room in house, where the whole booking settles (what the booking dialog's checkout is);
     * otherwise the desk checking this room out alone while the others stay.
     */
    private fun opener(
        scope: BookingScope,
        row: AdmittedStay,
        intent: ReservationCheckoutIntent,
    ): CheckoutOpener =
        when {
            intent.trigger == CheckoutTrigger.GUEST -> CheckoutOpener.GUEST
            (row as? ManagedReservation)?.let { billing.settlement(scope.id, it.id).mustSettle } == true -> CheckoutOpener.RECEPTION
            else -> CheckoutOpener.ROOM
        }

    private fun capture(
        scope: BookingScope,
        row: AdmittedStay,
        kind: CheckoutFactKind,
        intent: ReservationCheckoutIntent,
        inspectionCompleted: Boolean = false,
        invoicePrintedAt: Instant? = null,
    ) = process.checkout(
        CheckoutFact(
            scope.id,
            row.bookingId,
            kind,
            listOf(CheckoutRoomFact(row.id, row.roomId, inspectionCompleted)),
            scope.actor?.id,
            scope.now,
            opener = opener(scope, row, intent),
            invoicePrintedAt = invoicePrintedAt,
            keyReturnedAt = intent.keyReturnedAt,
            balance = if (intent.finalizedAt != null) 0 else null,
            reservationId = row.id,
        ),
    )
}
