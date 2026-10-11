package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.BookingInspections
import com.diid.stayflow.booking.application.port.outbound.ReservationBilling
import com.diid.stayflow.booking.domain.model.AdmittedStay
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.CheckoutStage
import com.diid.stayflow.booking.domain.model.InspectionStatus
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.ReservationCheckoutIntents
import com.diid.stayflow.booking.domain.service.CheckoutStagePolicy

/** Read-only projection for a page: no workflow writes, price posting, events or caller billing grants. */
class ManagedCheckoutStages(
    private val bookings: BookingRepository,
    private val intents: ReservationCheckoutIntents,
    private val inspections: BookingInspections,
    private val billing: ReservationBilling,
) {
    fun read(
        scope: BookingScope,
        rows: List<AdmittedStay>,
    ): Map<String, CheckoutStage?> {
        val inHouse = rows.filter { it.status == BookingRoomStatus.IN_HOUSE }
        if (inHouse.isEmpty()) return emptyMap()
        val ids = inHouse.map { it.id }.toSet()
        val bookingIds = inHouse.mapNotNull { it.bookingId }.toSet()
        val rooms = bookings.rooms(scope.id, bookingIds).associateBy { it.reservationId }
        val workflows = bookings.checkouts(scope.id, bookingIds).associateBy { it.bookingId }
        val saved = intents.findAll(scope.id, ids).associateBy { it.reservationId }
        val taskIds = (workflows.values.flatMap { it.inspectionTaskIds } + saved.values.mapNotNull { it.inspectionTaskId }).toSet()
        // Task's existing internal outcomes contract accepts at most 100 ids per call.
        val outcomes = taskIds.chunked(100).flatMap { inspections.outcomes(scope.id, it) }.associateBy { it.taskId }
        val legacyRequests =
            ids
                .filter { id ->
                    val room = rooms[id]
                    val previous = saved[id]
                    room?.checkoutRequestedAt != null && workflows[room.bookingId] == null &&
                        (previous == null || room.checkoutRequestedAt.isAfter(previous.requestedAt))
                }.toSet()
        val latest = if (legacyRequests.isEmpty()) emptyMap() else inspections.forReservations(scope.id, legacyRequests)
        val priced = inHouse.filter { scope.accommodation.native && it.price != null }
        val pricedIds = priced.map { it.id }.toSet()
        val financial =
            if (priced.isEmpty()) {
                null
            } else {
                billing.checkoutSettlements(
                    scope.id,
                    pricedIds,
                    priced.mapNotNull { it.bookingId }.toSet(),
                )
            }
        val policy = CheckoutStagePolicy()
        return inHouse.associate { row ->
            val workflow = workflows[row.bookingId]
            val intent = saved[row.id]?.takeUnless { row.id in legacyRequests }?.takeIf { it.active }
            val requested = row.id in legacyRequests
            val started = intent != null || workflow?.finalized == false || requested
            val inspectionPending =
                when {
                    intent != null -> {
                        intent.inspectionRequired && intent.inspectionCompletedAt == null &&
                            outcomes[intent.inspectionTaskId]?.status != InspectionStatus.COMPLETED
                    }

                    workflow != null -> {
                        !workflow.inspectionProgress(outcomes.values.toList(), scope.now).inspected
                    }

                    requested -> {
                        latest[row.id]?.status == InspectionStatus.PENDING
                    }

                    else -> {
                        false
                    }
                }
            val charged = intent?.chargesRecordedAt != null || (intent == null && workflow?.chargesRecordedAt != null)
            val settlement = financial?.reservations?.get(row.id)
            val paymentRequired =
                row.id in pricedIds &&
                    if (intent != null) {
                        settlement?.paymentRequired == true
                    } else {
                        (financial?.bookingBalances?.get(row.bookingId) ?: 0L) > 0
                    }
            row.id to policy.stage(row.status, started, inspectionPending, charged, paymentRequired)
        }
    }
}
