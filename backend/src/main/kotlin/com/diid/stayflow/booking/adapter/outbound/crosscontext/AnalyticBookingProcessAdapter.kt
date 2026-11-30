package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.analytic.application.command.CheckInDeclarationInput
import com.diid.stayflow.analytic.application.command.CheckedInRoomInput
import com.diid.stayflow.analytic.application.command.CheckoutRoomInput
import com.diid.stayflow.analytic.application.command.RecordCheckInProcessCommand
import com.diid.stayflow.analytic.application.command.RecordCheckoutProgressCommand
import com.diid.stayflow.analytic.application.port.inbound.RecordCheckInProcessUseCase
import com.diid.stayflow.analytic.application.port.inbound.RecordCheckoutProgressUseCase
import com.diid.stayflow.analytic.application.result.ProcessFactOutcome
import com.diid.stayflow.booking.application.port.outbound.BookingProcessCapture
import com.diid.stayflow.booking.application.port.outbound.CheckInFact
import com.diid.stayflow.booking.application.port.outbound.CheckoutFact
import com.diid.stayflow.booking.application.port.outbound.CheckoutProcessLink
import org.slf4j.LoggerFactory

/**
 * Analytic's check-in and checkout cases. A checkout capture a case refuses keeps analytic's code and fails the booking
 * step; a check-in is already done, so a case that cannot take it is only logged (no PII) and the booking commits.
 */
class AnalyticBookingProcessAdapter(
    private val checkIns: RecordCheckInProcessUseCase,
    private val checkouts: RecordCheckoutProgressUseCase,
) : BookingProcessCapture {
    private val logger = LoggerFactory.getLogger(javaClass)

    override fun checkedIn(fact: CheckInFact) {
        val outcome = bookingContext { checkIns.execute(command(fact)) }
        if (outcome is ProcessFactOutcome.Refused) {
            logger.warn(
                "Check-in process case {} took no events of a committed check-in: {} {}",
                outcome.caseId,
                outcome.code,
                outcome.reason,
            )
        }
    }

    private fun command(fact: CheckInFact) =
        RecordCheckInProcessCommand(
            fact.accommodationId,
            fact.bookingId,
            fact.bookingRoomId,
            fact.roomId,
            fact.reservationId,
            fact.source,
            fact.staffId,
            fact.checkedInAt,
            fact.declarations.map { CheckInDeclarationInput(it.declaredAt, it.deskOpenedAt, it.correctedAt, it.members) },
            fact.preArrival,
            fact.assignedAtCheckIn,
            fact.adults,
            fact.children,
            fact.earlyCheckInSurcharge,
            fact.credentialExpiresAt,
            fact.processCaseId,
            fact.checkinGroupIds,
            fact.alongside.map {
                CheckedInRoomInput(
                    it.bookingId,
                    it.bookingRoomId,
                    it.reservationId,
                    it.earlyCheckInSurcharge,
                    it.credentialExpiresAt,
                )
            },
        )

    override fun checkout(fact: CheckoutFact): List<CheckoutProcessLink> =
        bookingContext {
            checkouts
                .execute(
                    RecordCheckoutProgressCommand(
                        fact.accommodationId,
                        fact.bookingId,
                        fact.kind.code,
                        fact.rooms.map { CheckoutRoomInput(it.bookingRoomId, it.roomId, it.inspectionCompleted) },
                        fact.actorId,
                        fact.occurredAt,
                        fact.bookingRooms,
                        fact.opener?.code,
                        fact.balance,
                        fact.invoicePrintedAt,
                        fact.keyReturnedAt,
                        fact.lines,
                        fact.extrasTotal,
                        fact.lateSurcharge,
                        fact.reservationId,
                    ),
                ).cases
                .map { CheckoutProcessLink(it.bookingRoomId, it.caseId) }
        }
}
