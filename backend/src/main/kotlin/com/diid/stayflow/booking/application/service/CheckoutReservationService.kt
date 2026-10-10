package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.CheckoutReservationCommand
import com.diid.stayflow.booking.application.port.inbound.CheckoutReservationUseCase
import com.diid.stayflow.booking.application.port.inbound.PrintReservationCheckoutInvoiceUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationCheckoutPreviewUseCase
import com.diid.stayflow.booking.application.port.inbound.RequestReservationCheckoutInspectionUseCase
import com.diid.stayflow.booking.application.port.inbound.SkipReservationCheckoutInspectionUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingInspections
import com.diid.stayflow.booking.application.port.outbound.BookingPricing
import com.diid.stayflow.booking.application.port.outbound.BookingStayGuests
import com.diid.stayflow.booking.application.port.outbound.BookingSurcharges
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.ReservationBilling
import com.diid.stayflow.booking.application.port.outbound.ReservationCheckoutInvoices
import com.diid.stayflow.booking.application.result.ReservationCheckoutPreviewResult
import com.diid.stayflow.booking.application.result.ReservationCheckoutResult
import com.diid.stayflow.booking.domain.exception.BookingFailure
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.model.AdmittedStay
import com.diid.stayflow.booking.domain.model.BookingHistoryAction
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.CheckoutTrigger
import com.diid.stayflow.booking.domain.model.ExternalStay
import com.diid.stayflow.booking.domain.model.InspectionStatus
import com.diid.stayflow.booking.domain.model.ManagedReservation
import com.diid.stayflow.booking.domain.model.Reservation
import com.diid.stayflow.booking.domain.model.ReservationCheckoutIntent
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository
import com.diid.stayflow.booking.domain.service.ReservationPolicy
import java.time.Instant

/**
 * The stay owns departure; an optional booking only supplies its original commercial price/voucher, and ends when the
 * last of its rooms leaves here. A group admitted at an external PMS hotel (T11) checks out through the same steps
 * without money: key return, then the room.
 *
 * The room is inspected only when reception sends it ([requestInspection]); [skipInspection] goes on to the fees
 * without. A checkout executed before either choice goes on without an inspection, so inspection never blocks it.
 */
class CheckoutReservationService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val desk: ManagedReservationDesk,
    private val reservations: ManagedReservationRepository,
    private val stays: ReservationStays,
    private val inspections: BookingInspections,
    private val guards: CheckoutGuards,
    private val surcharges: BookingSurcharges,
    private val pricing: BookingPricing,
    private val billing: ReservationBilling,
    private val flow: ReservationCheckoutFlow,
    private val invoices: ReservationCheckoutInvoices,
    private val bookings: BookingRepository,
    private val bookingDesk: BookingDesk,
    private val guests: BookingStayGuests,
) : CheckoutReservationUseCase,
    ReadReservationCheckoutPreviewUseCase,
    RequestReservationCheckoutInspectionUseCase,
    SkipReservationCheckoutInspectionUseCase,
    PrintReservationCheckoutInvoiceUseCase {
    private val departure = ReservationDeparturePricing(pricing, surcharges, access)
    private val policy = ReservationPolicy()

    override fun preview(
        accommodationId: String,
        reservationId: String,
    ): ReservationCheckoutPreviewResult =
        bookingOperation {
            val scope = access.requireDesk(accommodationId, BookingPermission.STAY_CHECK_OUT)
            work.execute {
                val (admitted, stay) = desk.lockedStay(scope, reservationId)
                previewOf(scope, admitted, stay)
            }
        }

    override fun requestInspection(
        accommodationId: String,
        reservationId: String,
    ): ReservationCheckoutPreviewResult = choose(accommodationId, reservationId, flow::requestInspection)

    override fun skipInspection(
        accommodationId: String,
        reservationId: String,
    ): ReservationCheckoutPreviewResult = choose(accommodationId, reservationId, flow::skipInspection)

    override fun printInvoice(
        accommodationId: String,
        reservationId: String,
    ) = bookingOperation {
        val scope = access.requireDesk(accommodationId, BookingPermission.STAY_CHECK_OUT)
        work.execute {
            val (admitted, _) = desk.lockedStay(scope, reservationId)
            admitted.requireInHouse()
            val intent = flow.snapshot(scope, admitted.id) ?: return@execute
            val mustSettle = (admitted as? ManagedReservation)?.let { billing.settlement(scope.id, it.id).mustSettle } == true
            flow.printInvoice(scope, admitted, intent, mustSettle)
        }
    }

    /**
     * Reception's inspection choice for this stay; the answer is the preview the checkout screen reads next. A stay already
     * checked out has nothing to choose.
     */
    private fun choose(
        accommodationId: String,
        reservationId: String,
        choice: (BookingScope, AdmittedStay, ReservationCheckoutIntent) -> ReservationCheckoutIntent,
    ): ReservationCheckoutPreviewResult =
        bookingOperation {
            val scope = access.requireDesk(accommodationId, BookingPermission.STAY_CHECK_OUT)
            work.execute {
                val (admitted, stay) = desk.lockedStay(scope, reservationId)
                if (admitted.status != BookingRoomStatus.CHECKED_OUT) {
                    admitted.requireInHouse()
                    choice(scope, admitted, flow.begin(scope, admitted, CheckoutTrigger.RECEPTION).first)
                }
                previewOf(scope, admitted, stay)
            }
        }

    private fun previewOf(
        scope: BookingScope,
        admitted: AdmittedStay,
        stay: Reservation,
    ): ReservationCheckoutPreviewResult {
        val intent = flow.snapshot(scope, admitted.id)
        val completedAt =
            intent?.inspectionCompletedAt ?: intent?.inspectionTaskId?.let { task ->
                inspections
                    .outcomes(scope.id, listOf(task))
                    .singleOrNull()
                    ?.takeIf { it.status == InspectionStatus.COMPLETED }
                    ?.completedAt
            }
        val row =
            when (admitted) {
                is ExternalStay -> {
                    return moneyFreePreview(admitted, intent, completedAt)
                }

                is ManagedReservation -> {
                    access.requireFolio(scope)
                    admitted
                }
            }
        // Settlement only reads the already-created folio. Never call open/price/replace from GET.
        val settlement = billing.settlement(scope.id, row.id)
        val state =
            when {
                row.status == BookingRoomStatus.CHECKED_OUT -> "CHECKED_OUT"
                intent == null || !intent.inspectionDecided -> "NOT_STARTED"
                intent.inspectionRequired && completedAt == null -> "INSPECTION_PENDING"
                intent.reviewedAt == null || intent.chargesRecordedAt == null -> "REVIEW_REQUIRED"
                settlement.paymentRequired -> "PAYMENT_REQUIRED"
                settlement.mustSettle && settlement.balance < 0 -> "REFUND_REQUIRED"
                else -> "KEY_RETURN_REQUIRED"
            }
        val priced = state !in setOf("NOT_STARTED", "INSPECTION_PENDING", "CHECKED_OUT")
        val policy =
            if (priced) {
                try {
                    departure.quote(scope, row, stay, false, null)
                    null
                } catch (failure: BookingFailure) {
                    if (failure.code !in
                        setOf(
                            "BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED",
                            "BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED",
                        )
                    ) {
                        throw failure
                    }
                    failure
                }
            } else {
                null
            }
        val overdue = if (priced) departure.overdue(scope, row, stay) else null
        return ReservationCheckoutPreviewResult(
            row.id,
            state,
            settlement.folioId,
            if (access.seesFolio(scope)) settlement.balance else null,
            settlement.reservationId,
            intent?.inspectionTaskId,
            intent?.inspectionRequired ?: false,
            completedAt,
            if (access.seesFolio(scope)) intent?.reviewNote else null,
            intent?.reviewedAt,
            intent?.reviewVersion ?: 0,
            policy?.code,
            (policy?.params ?: emptyMap()).let { if (access.seesFolio(scope)) it else it - "amount" },
            intent?.trigger?.name,
            overdue,
            settlement.mustSettle,
        )
    }

    override fun execute(command: CheckoutReservationCommand) =
        bookingOperation {
            val scope = access.requireDesk(command.accommodationId, BookingPermission.STAY_CHECK_OUT)
            val extras = command.extras?.let(CheckoutChargeLines::parse)
            val review = command.reviewNote != null || extras != null || command.expectedReviewVersion != null
            try {
                work.execute {
                    val (admitted, stay) = desk.lockedStay(scope, command.reservationId)
                    val row =
                        when (admitted) {
                            is ExternalStay -> {
                                policy.requireMoneyFreeCheckout(extras != null, review, command.applyLateSurcharge)
                                return@execute moneyFree(scope, command, admitted)
                            }

                            is ManagedReservation -> {
                                access.requireFolio(scope)
                                if (review) {
                                    access.require(scope.id, "billing.folio.adjust", write = true)
                                    if (command.reviewNote == null || extras == null || command.expectedReviewVersion == null) {
                                        invalidField(
                                            "reviewNote",
                                            "A fee review requires a reason, explicit extras and the current review version",
                                        )
                                    }
                                }
                                admitted
                            }
                        }
                    val folioId = billing.open(scope.id, row.id, null)

                    fun progress(
                        state: String,
                        amount: Long? = null,
                        target: String? = null,
                        task: String? = null,
                        folio: String? = folioId,
                    ) = ReservationCheckoutResult(row.id, state, folio, if (access.seesFolio(scope)) amount else null, target, task)
                    if (row.status == BookingRoomStatus.CHECKED_OUT) return@execute progress("CHECKED_OUT", 0)
                    row.requireInHouse()
                    var intent = flow.begin(scope, row, CheckoutTrigger.RECEPTION).first
                    intent = settled(scope, row, intent)
                    if (intent.inspectionPending) {
                        return@execute progress("INSPECTION_PENDING", task = intent.inspectionTaskId)
                    }
                    guards.require(scope, row.bookingId, row.id)
                    if (intent.reviewedAt == null && command.reviewNote == null) {
                        return@execute progress("REVIEW_REQUIRED", task = intent.inspectionTaskId)
                    }
                    val (price, late) = departure.quote(scope, row, stay, command.confirmEarlyDeparture, command.applyLateSurcharge)
                    val priced = row.priced(price, scope.now)
                    if (priced.price != row.price) desk.price(scope, priced, "Tiền phòng")
                    billing.surcharge(scope.id, row.id, late, early = false, scope.author())
                    extras?.let { billing.replaceCheckoutExtras(scope.id, row.id, it, scope.author()) }
                    command.reviewNote?.let { note ->
                        intent = flow.review(scope, row, intent, note, command.expectedReviewVersion)
                    }
                    val settlement = billing.settlement(scope.id, row.id)
                    intent = flow.priced(scope, row, intent, settlement.mustSettle)
                    if (settlement.mustSettle && settlement.balance != 0L) {
                        return@execute progress(
                            if (settlement.balance >
                                0
                            ) {
                                "PAYMENT_REQUIRED"
                            } else {
                                "REFUND_REQUIRED"
                            },
                            settlement.balance,
                            settlement.reservationId,
                            folio = settlement.folioId,
                        )
                    }
                    if (!command.keyReturned) {
                        return@execute progress(
                            "KEY_RETURN_REQUIRED",
                            settlement.balance,
                            settlement.reservationId,
                            folio = settlement.folioId,
                        )
                    }
                    // Rechecked inside the same room/folio transaction; closing also ends QR, requests and cleans the room once.
                    billing.requireSettled(scope.id, row.id)
                    stays.close(scope.id, row.id, scope.now)
                    reservations.update(priced.copy(status = BookingRoomStatus.CHECKED_OUT, checkedOutAt = scope.now))
                    billing.finish(scope.id, row.id)
                    flow.finish(scope, priced, intent, settlement.mustSettle)
                    invoices.queue(scope.id, row.id, null)
                    row.bookingId?.let { endBooking(scope, it, priced) }
                    desk.record(
                        scope,
                        priced,
                        "stay.checked_out",
                        mapOf(
                            "folioId" to folioId,
                            "lateSurcharge" to late,
                            "keyReturned" to true,
                            "roomTotal" to price.total,
                        ),
                    )
                    progress("CHECKED_OUT", settlement.balance, settlement.reservationId)
                }
            } catch (failure: BookingFailure) {
                val amountCodes = setOf("BOOKING_CHECKOUT_CASH_PENDING", "BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED")
                if (!access.seesFolio(scope) && failure.code in amountCodes) {
                    throw BookingFailure(failure.code, failure.kind, failure.message.orEmpty(), failure.params - "amount")
                }
                throw failure
            }
        }

    /**
     * A booking whose last room left through this checkout ends as booking finalize ends it: CHECKED_OUT, history
     * `checked_out`, identity purge scheduled. Its rows are already out and this stay's invoice is already queued. A room
     * still in house or awaiting arrival keeps the booking CHECKED_IN.
     */
    private fun endBooking(
        scope: BookingScope,
        bookingId: String,
        row: ManagedReservation,
    ) {
        if (bookings.rooms(scope.id, listOf(bookingId)).any { it.status.live }) return
        val booking = bookings.find(scope.id, bookingId) ?: return
        val out = booking.checkOut(scope.now)
        bookingDesk.save(out)
        guests.schedulePurge(scope.id, booking.id, scope.now, booking.bookerGuestId)
        val early =
            if (out.checkOutAt != booking.checkOutAt) {
                mapOf("scheduledCheckOut" to booking.checkOutAt.toString(), "checkOut" to out.checkOutAt.toString())
            } else {
                emptyMap()
            }
        bookingDesk.record(
            scope,
            out,
            BookingHistoryAction.CHECKED_OUT,
            mapOf("from" to booking.status.name, "to" to out.status.name, "rooms" to listOf(row.id)) + early,
        )
    }

    /**
     * Where the inspection stands when the desk moves on: a sent inspection's result is read from its task, and a checkout
     * reception never chose for goes on without one.
     */
    private fun settled(
        scope: BookingScope,
        row: AdmittedStay,
        intent: ReservationCheckoutIntent,
    ): ReservationCheckoutIntent {
        if (!intent.inspectionDecided) return flow.skipInspection(scope, row, intent)
        val task = intent.inspectionTaskId ?: return intent
        return flow.inspected(scope, intent, task)
    }

    /**
     * An external PMS keeps the money (T11): after the inspection and the key, the stay ends and the room is cleaned. The
     * command carries no money term ([ReservationPolicy.requireMoneyFreeCheckout]).
     */
    private fun moneyFree(
        scope: BookingScope,
        command: CheckoutReservationCommand,
        stay: ExternalStay,
    ): ReservationCheckoutResult {
        fun progress(
            state: String,
            task: String? = null,
        ) = ReservationCheckoutResult(stay.id, state, null, null, null, task)
        if (stay.status == BookingRoomStatus.CHECKED_OUT) return progress("CHECKED_OUT")
        var intent = flow.begin(scope, stay, CheckoutTrigger.RECEPTION).first
        intent = settled(scope, stay, intent)
        if (intent.inspectionPending) {
            return progress("INSPECTION_PENDING", task = intent.inspectionTaskId)
        }
        guards.require(scope, null, stay.id)
        if (!command.keyReturned) return progress("KEY_RETURN_REQUIRED")
        // Closing ends the QR and the stay's requests and dirties the room with one cleaning task.
        stays.close(scope.id, stay.id, scope.now)
        flow.finish(scope, stay, intent, mustSettle = false)
        desk.record(scope, stay, "stay.checked_out", mapOf("keyReturned" to true))
        return progress("CHECKED_OUT")
    }

    /** [moneyFree]'s steps without any balance, fee review or late surcharge policy. */
    private fun moneyFreePreview(
        stay: ExternalStay,
        intent: ReservationCheckoutIntent?,
        completedAt: Instant?,
    ) = ReservationCheckoutPreviewResult(
        reservationId = stay.id,
        state =
            when {
                stay.status == BookingRoomStatus.CHECKED_OUT -> "CHECKED_OUT"
                intent == null || !intent.inspectionDecided -> "NOT_STARTED"
                intent.inspectionRequired && completedAt == null -> "INSPECTION_PENDING"
                else -> "KEY_RETURN_REQUIRED"
            },
        folioId = null,
        balance = null,
        settlementReservationId = null,
        inspectionTaskId = intent?.inspectionTaskId,
        inspectionRequired = intent?.inspectionRequired ?: false,
        inspectionCompletedAt = completedAt,
        reviewNote = null,
        reviewedAt = null,
        reviewVersion = 0,
        policyCode = null,
        policyParams = emptyMap(),
        triggerSource = intent?.trigger?.name,
    )
}
