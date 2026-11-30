package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.command.CheckoutRoomInput
import com.diid.stayflow.analytic.application.command.RecordCheckoutProgressCommand
import com.diid.stayflow.analytic.application.port.inbound.RecordCheckoutProgressUseCase
import com.diid.stayflow.analytic.application.port.outbound.AnalyticUnitOfWork
import com.diid.stayflow.analytic.application.port.outbound.CheckoutPayments
import com.diid.stayflow.analytic.application.result.CheckoutCaseResult
import com.diid.stayflow.analytic.application.result.CheckoutProgressResult
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.CheckoutCase
import com.diid.stayflow.analytic.domain.model.CheckoutDesk
import com.diid.stayflow.analytic.domain.model.CheckoutMoney
import com.diid.stayflow.analytic.domain.model.CheckoutOpening
import com.diid.stayflow.analytic.domain.model.CheckoutPosition
import com.diid.stayflow.analytic.domain.model.CheckoutProcess
import com.diid.stayflow.analytic.domain.model.CheckoutRoom
import com.diid.stayflow.analytic.domain.model.CheckoutSettlement
import com.diid.stayflow.analytic.domain.model.ProcessCaseSubject
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessEventDraft
import com.diid.stayflow.analytic.domain.model.ProcessStepOrigin
import com.diid.stayflow.analytic.domain.model.ProcessTokenWalker
import com.diid.stayflow.analytic.domain.model.TimedProcessStep
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository
import com.diid.stayflow.analytic.domain.port.outbound.ProcessCaseSubjectRepository
import java.time.Instant

/**
 * The calling context has already authorized and applied the checkout step; this draws it on the checkout case of each
 * room. A room's case is found by its booking room ([ProcessCaseSubjectRepository]); only `opened` and
 * `room_checked_out` open one, and only while the checkout process is active. A case already open is reused: a room the
 * guest asked to leave keeps its case when the desk then starts the whole booking's checkout.
 *
 * A case of version 2 ([CheckoutProcess.STEP_TIMES_VERSION]) keeps the housekeeping lane's drawing and takes the desk's
 * steps one at a time through the token walker, as the process log's observer: what the screens already reported
 * (the steps shown, the key ticked) stands, and these facts complete or schedule the steps around them
 * ([CheckoutDesk]). A fact such a case cannot take records nothing, or ends the case `out_of_sync`, and never fails the
 * business that caused it.
 */
class RecordCheckoutProgressService(
    private val work: AnalyticUnitOfWork,
    private val processes: BpmnProcessRepository,
    private val subjects: ProcessCaseSubjectRepository,
    private val payments: CheckoutPayments,
    private val recorder: ProcessEventRecorder,
    private val boundary: AnalyticBoundary,
    private val graphs: ProcessGraphs,
) : RecordCheckoutProgressUseCase {
    private val guestAttempts = GuestCheckoutAttempts(recorder, subjects)

    override fun execute(command: RecordCheckoutProgressCommand): CheckoutProgressResult =
        boundary.execute {
            val step = Step.parse(command.step)
            analyticRequire(
                command.accommodationId.isNotBlank() && (command.bookingId == null || command.bookingId.isNotBlank()),
                AnalyticFailureKind.INVALID_INPUT,
                "Checkout booking is required",
            )
            analyticRequire(
                command.bookingRooms == null || command.bookingRooms > 0,
                AnalyticFailureKind.INVALID_INPUT,
                "Booking rooms must be positive",
            )
            work.execute { CheckoutProgressResult(command.rooms.mapNotNull { draw(step, command, it) }) }
        }

    private fun draw(
        step: Step,
        command: RecordCheckoutProgressCommand,
        input: CheckoutRoomInput,
    ): CheckoutCaseResult? {
        val room = CheckoutRoom(command.bookingId, input.bookingRoomId, input.roomId)
        // Whoever may open the room's case first waits for any other opener of it, then looks for the case it opened.
        if (step.opens) subjects.lockOpening(CheckoutProcess.ID, room.bookingRoomId)
        val subject =
            subjects
                .findOpen(command.accommodationId, CheckoutProcess.ID, room.bookingRoomId)
                ?.takeUnless { endsUnconfirmedGuestAttempt(step, command, it) }
                ?: if (step.opens) open(step, command, room) else null
        subject ?: return null
        val result = CheckoutCaseResult(room.bookingRoomId, subject.caseId)
        if (subject.processVersion >= CheckoutProcess.STEP_TIMES_VERSION) {
            drawSteps(step, command, input, room, subject)
            return result
        }
        if (step == Step.OPENED) return result
        if (step == Step.INVOICE_PRINTED) return result
        val now = command.occurredAt
        val booking = command.bookingRooms?.let { mapOf("booking_rooms" to it) }.orEmpty()
        recorder.record(command.accommodationId, CheckoutProcess.ID, subject.processVersion, subject.caseId, now) { history ->
            val case = CheckoutCase.rehydrate(history) ?: return@record emptyList()
            case.requireAccommodation(command.accommodationId)
            when (step) {
                Step.OPENED, Step.INVOICE_PRINTED -> {
                    emptyList()
                }

                Step.INSPECTION_REQUESTED -> {
                    case.inspectionRequested(booking, command.actorId, now, recorder::newId)
                }

                Step.INSPECTION_SKIPPED -> {
                    case.inspectionSkipped(booking, command.actorId, now, recorder::newId)
                }

                Step.INSPECTED_BEFORE -> {
                    if (input.inspectionCompleted) case.inspectedBefore(now, recorder::newId) else emptyList()
                }

                Step.CHARGES_RECORDED -> {
                    case.chargesRecorded(booking + charges(command), command.actorId, now, recorder::newId)
                }

                Step.KEY_RETURNED -> {
                    // A refund still owed when the key came back settles at finalize, after the refund.
                    if (command.balance == 0L) {
                        settlement(command, case, now)
                            ?.let { case.keyReturned(booking, it, command.actorId, now, recorder::newId) }
                            .orEmpty()
                    } else {
                        emptyList()
                    }
                }

                Step.FINALIZED -> {
                    case.finalized(booking, settlement(command, case, now), command.actorId, now, recorder::newId)
                }

                Step.ROOM_CHECKED_OUT -> {
                    case.roomCheckedOut(charges(command), command.actorId, now, recorder::newId)
                }

                Step.CANCELLED -> {
                    case.abort(booking, CheckoutCase.REASON_CHECKOUT_CANCELLED, command.actorId, now, recorder::newId)
                }

                Step.ROOM_REQUEST_CANCELLED -> {
                    case.abort(emptyMap(), CheckoutCase.REASON_ROOM_REQUEST_CANCELLED, command.actorId, now, recorder::newId)
                }

                Step.PMS_CHECKED_OUT -> {
                    case.abort(emptyMap(), CheckoutCase.REASON_PMS_CHECKOUT, null, now, recorder::newId)
                }
            }
        }
        if (step.ends) subjects.close(CheckoutProcess.ID, subject.caseId, now)
        return result
    }

    /**
     * The desk opening the room's checkout does not take up the checkout attempt the guest began and never confirmed: it
     * ends there, abandoned, and the desk's case is a new one that starts now (Q295 = A). The guest's own confirmation
     * is the one opening that continues it.
     */
    private fun endsUnconfirmedGuestAttempt(
        step: Step,
        command: RecordCheckoutProgressCommand,
        open: ProcessCaseSubject,
    ): Boolean =
        step.opens &&
            command.trigger != CheckoutOpening.GUEST.code &&
            guestAttempts.abandon(
                command.accommodationId,
                open.processVersion,
                open.caseId,
                CheckoutCase.REASON_GUEST_UNCONFIRMED,
                null,
                command.occurredAt,
            )

    /** A new case for the room; null while no checkout process is active. */
    private fun open(
        step: Step,
        command: RecordCheckoutProgressCommand,
        room: CheckoutRoom,
    ): ProcessCaseSubject? {
        val version = processes.activeVersion(CheckoutProcess.ID) ?: return null
        if (step == Step.INVOICE_PRINTED) return null
        val opening = if (step == Step.ROOM_CHECKED_OUT) CheckoutOpening.ROOM else CheckoutOpening.parse(command.trigger)
        val subject =
            ProcessCaseSubject(
                CheckoutProcess.ID,
                room.bookingRoomId,
                recorder.newId(),
                version,
                command.accommodationId,
                command.occurredAt,
            )
        subjects.open(subject)
        recorder.record(command.accommodationId, CheckoutProcess.ID, version, subject.caseId, command.occurredAt) { history ->
            analyticRequire(history.isEmpty(), AnalyticFailureKind.CONFLICT, "Process case already exists")
            val booking = command.bookingRooms?.let { mapOf("booking_rooms" to it) }.orEmpty()
            if (version >= CheckoutProcess.STEP_TIMES_VERSION) {
                CheckoutCase.start(room, command.actorId, command.occurredAt, recorder::newId, booking)
            } else {
                CheckoutCase.open(room, opening, command.actorId, command.occurredAt, recorder::newId, booking)
            }
        }
        return subject
    }

    /**
     * The fact on a case of version 2. Each phase is a record of its own, so the next one sees what the one before
     * wrote; a phase that cannot be taken records nothing and the later ones still try.
     */
    private fun drawSteps(
        step: Step,
        command: RecordCheckoutProgressCommand,
        input: CheckoutRoomInput,
        room: CheckoutRoom,
        subject: ProcessCaseSubject,
    ) {
        val opening = command.trigger?.let { CheckoutOpening.parse(it) } ?: CheckoutOpening.RECEPTION
        val attributes = room.attributes + attributesOf(command)
        val at = command.occurredAt

        fun phase(plan: (CheckoutCase, CheckoutDesk) -> List<TimedProcessStep>) =
            walk(command, subject, room) { case, desk -> plan(case, desk) }

        fun choose(
            case: CheckoutCase,
            desk: CheckoutDesk,
        ) = if (case.position == CheckoutPosition.AWAITING_CHOICE) desk.inspectionSkipped(opening, attributes, at) else emptyList()

        when (step) {
            Step.OPENED -> {
                if (opening == CheckoutOpening.GUEST) phase { _, desk -> desk.openerSteps(opening, attributes, at) }
            }

            Step.INSPECTION_REQUESTED -> {
                phase { case, desk ->
                    if (case.position ==
                        CheckoutPosition.AWAITING_CHOICE
                    ) {
                        desk.inspectionRequested(opening, attributes, at)
                    } else {
                        emptyList()
                    }
                }
            }

            Step.INSPECTION_SKIPPED -> {
                phase { case, desk ->
                    if (case.position == CheckoutPosition.AWAITING_CHOICE) desk.inspectionSkipped(opening, attributes, at) else emptyList()
                }
                recordCase(command, subject, room) { case -> case.inspectionSkipped(attributes, command.actorId, at, recorder::newId) }
            }

            Step.INSPECTED_BEFORE -> {
                if (input.inspectionCompleted) recordCase(command, subject, room) { case -> case.inspectedBefore(at, recorder::newId) }
            }

            Step.CHARGES_RECORDED -> {
                phase { case, desk ->
                    when (case.position) {
                        CheckoutPosition.AWAITING_CHOICE -> {
                            choose(case, desk) +
                                desk.chargesSent(attributes + charges(command), at, ahead = true)
                        }

                        else -> {
                            desk.chargesSent(attributes + charges(command), at)
                        }
                    }
                }
            }

            Step.INVOICE_PRINTED -> {
                phase { _, desk ->
                    val printedAt = command.invoicePrintedAt ?: at
                    desk.invoicePrinted(printedAt, firstPaymentSince(command, desk), attributes)
                }
            }

            Step.KEY_RETURNED -> {
                // A refund still owed when the key came back settles at finalize, after the refund.
                if (command.balance == 0L) {
                    settle(command, subject, room, attributes)
                    phase { _, desk -> desk.keyReturned(command.keyReturnedAt ?: at, attributes) }
                }
            }

            Step.FINALIZED -> {
                settle(command, subject, room, attributes)
                phase { _, desk -> desk.keyReturned(command.keyReturnedAt ?: at, attributes) }
                phase { _, desk -> desk.finalized(at, attributes) }
                outOfSync(command, subject, room, attributes)
            }

            Step.ROOM_CHECKED_OUT -> {
                phase { case, desk -> choose(case, desk) }
                recordCase(command, subject, room) { case -> case.inspectedBefore(at, recorder::newId) }
                phase { case, desk ->
                    if (case.position ==
                        CheckoutPosition.SUMMARIZING
                    ) {
                        desk.roomCheckedOut(at, attributes + charges(command))
                    } else {
                        emptyList()
                    }
                }
                outOfSync(command, subject, room, attributes)
            }

            Step.CANCELLED -> {
                recordCase(command, subject, room) { case ->
                    case.abort(attributes, CheckoutCase.REASON_CHECKOUT_CANCELLED, command.actorId, at, recorder::newId)
                }
            }

            Step.ROOM_REQUEST_CANCELLED -> {
                recordCase(command, subject, room) { case ->
                    case.abort(emptyMap(), CheckoutCase.REASON_ROOM_REQUEST_CANCELLED, command.actorId, at, recorder::newId)
                }
            }

            Step.PMS_CHECKED_OUT -> {
                recordCase(command, subject, room) { case ->
                    case.abort(emptyMap(), CheckoutCase.REASON_PMS_CHECKOUT, null, at, recorder::newId)
                }
            }
        }
        if (step.ends) subjects.close(CheckoutProcess.ID, subject.caseId, at)
    }

    /** The invoice step is settled from how the folio moved since the charges were sent. */
    private fun settle(
        command: RecordCheckoutProgressCommand,
        subject: ProcessCaseSubject,
        room: CheckoutRoom,
        attributes: Map<String, Any?>,
    ) {
        walk(command, subject, room) { _, desk ->
            if (!desk.settlementDue) return@walk emptyList()
            val moved =
                payments.since(
                    command.accommodationId,
                    desk.bookingId ?: command.bookingId,
                    desk.invoiceDueAt!!,
                    desk.reservationId ?: command.reservationId,
                )
            desk.settled(
                CheckoutMoney(moved.collected, moved.transferred, moved.refunded, moved.firstAt, moved.lastAt),
                command.invoicePrintedAt,
                command.occurredAt,
                attributes,
            )
        }
    }

    private fun firstPaymentSince(
        command: RecordCheckoutProgressCommand,
        desk: CheckoutDesk,
    ): Instant? =
        desk.invoiceDueAt?.let {
            payments
                .since(
                    command.accommodationId,
                    desk.bookingId ?: command.bookingId,
                    it,
                    desk.reservationId ?: command.reservationId,
                ).firstAt
        }

    /** The stay ended where its checkout case cannot draw that end from; the case closes `out_of_sync`. */
    private fun outOfSync(
        command: RecordCheckoutProgressCommand,
        subject: ProcessCaseSubject,
        room: CheckoutRoom,
        attributes: Map<String, Any?>,
    ) = recordCase(command, subject, room) { case ->
        case.abort(attributes, CheckoutCase.REASON_OUT_OF_SYNC, null, command.occurredAt, recorder::newId)
    }

    /**
     * Applies planned desk steps through the walker as server facts, each at its own moment. The moments are held to the
     * case's order: never before the latest event, never after the fact itself.
     */
    private fun walk(
        command: RecordCheckoutProgressCommand,
        subject: ProcessCaseSubject,
        room: CheckoutRoom,
        plan: (CheckoutCase, CheckoutDesk) -> List<TimedProcessStep>?,
    ): AnalyticFailure? {
        val graph = graphs.of(CheckoutProcess.ID, subject.processVersion)
        return recorder.tryRecord(
            command.accommodationId,
            CheckoutProcess.ID,
            subject.processVersion,
            subject.caseId,
            command.occurredAt,
        ) { history ->
            val case = CheckoutCase.rehydrate(history, room) ?: return@tryRecord emptyList()
            case.requireAccommodation(command.accommodationId)
            if (case.position.closed) return@tryRecord emptyList()
            val steps = plan(case, CheckoutDesk(history)).orEmpty()
            val walker = ProcessTokenWalker(graph, history, recorder::newId)
            var floor = history.maxOf { it.occurredAt }
            val ceiling = maxOf(command.occurredAt, floor)
            steps.flatMap { planned ->
                val at = planned.at.coerceIn(floor, ceiling)
                val person = graph.node(planned.step.elementId)?.kind?.human == true
                walker.apply(planned.step, ProcessStepOrigin.SERVER, if (person) command.actorId else null, at).also { floor = at }
            }
        }
    }

    /** Draws a housekeeping-lane or abort stretch of the case itself. */
    private fun recordCase(
        command: RecordCheckoutProgressCommand,
        subject: ProcessCaseSubject,
        room: CheckoutRoom,
        draw: (CheckoutCase) -> List<ProcessEventDraft>,
    ): AnalyticFailure? =
        recorder.tryRecord(
            command.accommodationId,
            CheckoutProcess.ID,
            subject.processVersion,
            subject.caseId,
            command.occurredAt,
        ) { history ->
            val case = CheckoutCase.rehydrate(history, room) ?: return@tryRecord emptyList()
            case.requireAccommodation(command.accommodationId)
            draw(case)
        }

    private fun attributesOf(command: RecordCheckoutProgressCommand): Map<String, Any?> =
        listOfNotNull(
            command.bookingRooms?.let { "booking_rooms" to it },
            command.reservationId?.let { "reservation_id" to it },
        ).toMap()

    /** How the folio was settled since the case's invoice step began; null when the case is not at it. */
    private fun settlement(
        command: RecordCheckoutProgressCommand,
        case: CheckoutCase,
        now: Instant,
    ): CheckoutSettlement? {
        val since = case.invoiceStartedAt ?: return null
        val moved = payments.since(command.accommodationId, command.bookingId, since, command.reservationId)
        return CheckoutSettlement(
            command.invoicePrintedAt,
            moved.collected,
            moved.transferred,
            moved.refunded,
            moved.lastAt,
            command.keyReturnedAt ?: now,
        )
    }

    private fun charges(command: RecordCheckoutProgressCommand): Map<String, Any?> =
        listOfNotNull(
            command.lines?.let { "lines" to it },
            command.extrasTotal?.let { "extras_total" to it },
            command.lateSurcharge?.let { "late_surcharge" to it },
        ).toMap()

    /**
     * [ends]: the room's checkout case ends with this step, drawn or not, and the room may open a new one. [opens]: the
     * step opens the room's case when it has none open.
     */
    private enum class Step(
        val code: String,
        val ends: Boolean = false,
        val opens: Boolean = false,
    ) {
        OPENED("opened", opens = true),
        INSPECTION_REQUESTED("inspection_requested"),
        INSPECTION_SKIPPED("inspection_skipped"),
        INSPECTED_BEFORE("inspected_before"),
        CHARGES_RECORDED("charges_recorded"),
        KEY_RETURNED("key_returned"),
        FINALIZED("finalized", true),
        ROOM_CHECKED_OUT("room_checked_out", ends = true, opens = true),
        CANCELLED("cancelled", true),
        ROOM_REQUEST_CANCELLED("room_request_cancelled", true),
        PMS_CHECKED_OUT("pms_checked_out", true),

        /** Version 2 only: the desk printed the invoice, which version 1 never drew. */
        INVOICE_PRINTED("invoice_printed"),
        ;

        companion object {
            fun parse(code: String): Step {
                val step = entries.firstOrNull { it.code == code }
                analyticRequire(step != null, AnalyticFailureKind.INVALID_INPUT, "Unknown checkout step")
                return step!!
            }
        }
    }
}
