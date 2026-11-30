package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadCheckoutChatUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadGuestCheckoutUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingInspections
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.GuestCheckoutInspection
import com.diid.stayflow.booking.application.result.GuestCheckoutProgressResult
import com.diid.stayflow.booking.application.result.GuestCheckoutResult
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.CheckoutTrigger
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository

/**
 * `GET /api/booking/guest/checkout-request`: whether checkout already started for the guest's own stay, so the guest
 * card survives a reload; both standalone reservations and rooms originally received from a booking retain
 * their own checkout progress. Legacy booking workflows remain readable.
 */
class ReadGuestCheckoutService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val inspections: BookingInspections,
    private val roomInspection: GuestCheckoutInspection,
    private val chat: ReadCheckoutChatUseCase,
    private val reservations: ManagedReservationRepository,
    private val reservationFlow: ReservationCheckoutFlow,
) : ReadGuestCheckoutUseCase {
    override fun execute(): GuestCheckoutResult? =
        bookingOperation {
            val scope = access.guest(write = false)
            work.execute {
                val managed = reservations.findStay(scope.id, scope.actorId())
                if (managed != null) {
                    val native = reservationFlow.guest(scope, managed.id)
                    if (native != null || managed.bookingId == null) return@execute native
                }
                val row = bookings.findStayRoom(scope.id, scope.actorId()) ?: missing()
                bookings.findCheckout(scope.id, row.bookingId)?.let { stored ->
                    // Derive current inspection progress without persisting a milestone or creating any work on GET.
                    val checkout =
                        if (stored.inspected || stored.finalized) {
                            stored
                        } else {
                            stored.inspectionProgress(inspections.outcomes(scope.id, stored.inspectionTaskIds), scope.now)
                        }
                    GuestCheckoutResult(
                        checkout.initiatedAt,
                        checkout.trigger.name,
                        GuestCheckoutProgressResult(
                            "BOOKING",
                            checkout.inspectionRequired,
                            checkout.inspectionCompletedAt,
                            checkout.chargesRecordedAt,
                            checkout.invoicePrintedAt,
                            checkout.keyReturnedAt,
                            checkout.finalizedAt,
                        ),
                        chat.execute(scope.id, scope.actorId(), checkout.initiatedAt),
                    )
                } ?: row.checkoutRequestedAt?.let { requestedAt ->
                    // An individual room is inspected only when reception sent it: a task exists then.
                    val inspection = roomInspection.read(scope.id, scope.actorId())
                    GuestCheckoutResult(
                        requestedAt,
                        CheckoutTrigger.GUEST.name,
                        GuestCheckoutProgressResult(
                            "ROOM",
                            inspection != null,
                            inspection?.completedAt,
                            null,
                            null,
                            null,
                            row.checkedOutAt,
                        ),
                        chat.execute(scope.id, scope.actorId(), requestedAt),
                    )
                }
            }
        }
}
