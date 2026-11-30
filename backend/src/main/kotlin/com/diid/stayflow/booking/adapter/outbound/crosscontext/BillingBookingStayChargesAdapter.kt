package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.command.BillingActorReference
import com.diid.stayflow.billing.application.command.CheckoutExtraLine
import com.diid.stayflow.billing.application.command.CheckoutLateSurchargeLine
import com.diid.stayflow.billing.application.command.CloseFolioCommand
import com.diid.stayflow.billing.application.command.MergeBookingFolioCommand
import com.diid.stayflow.billing.application.command.PostChargeCommand
import com.diid.stayflow.billing.application.command.ReplaceCheckoutChargesCommand
import com.diid.stayflow.billing.application.command.ReverseCheckInChargesCommand
import com.diid.stayflow.billing.application.command.SplitBookingFolioCommand
import com.diid.stayflow.billing.application.port.inbound.CloseFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.MergeBookingFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.PostChargeUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadFolioLinesUseCase
import com.diid.stayflow.billing.application.port.inbound.ReplaceCheckoutChargesUseCase
import com.diid.stayflow.billing.application.port.inbound.ReverseCheckInChargesUseCase
import com.diid.stayflow.billing.application.port.inbound.SplitBookingFolioUseCase
import com.diid.stayflow.billing.application.query.FolioQuery
import com.diid.stayflow.billing.application.result.BillingOperationException
import com.diid.stayflow.booking.application.port.outbound.BookingStayCharges
import com.diid.stayflow.booking.application.port.outbound.CheckInReversalCharges
import com.diid.stayflow.booking.application.port.outbound.CheckoutExtra
import com.diid.stayflow.booking.application.port.outbound.CheckoutLateSurcharge
import com.diid.stayflow.booking.application.port.outbound.FolioSummary
import com.diid.stayflow.booking.domain.model.BookingActorRef
import java.time.Instant

/** Billing's stay lines and folio close; writes join the booking transaction. */
class BillingBookingStayChargesAdapter(
    private val post: PostChargeUseCase,
    private val replace: ReplaceCheckoutChargesUseCase,
    private val close: CloseFolioUseCase,
    private val reverse: ReverseCheckInChargesUseCase,
    private val lines: ReadFolioLinesUseCase,
    private val split: SplitBookingFolioUseCase,
    private val merge: MergeBookingFolioUseCase,
) : BookingStayCharges {
    override fun splitFolio(
        accommodationId: String,
        bookingId: String,
        mode: String?,
        rooms: List<String>,
    ) {
        bookingContext { split.execute(SplitBookingFolioCommand(accommodationId, bookingId, mode, rooms)) }
    }

    override fun mergeFolios(
        accommodationId: String,
        bookingId: String,
    ) {
        bookingContext { merge.execute(MergeBookingFolioCommand(accommodationId, bookingId)) }
    }

    override fun postEarlyCheckIn(
        accommodationId: String,
        bookingId: String,
        bookingRoomId: String,
        amount: Long,
        description: String,
        actor: BookingActorRef?,
    ) {
        bookingContext {
            post.execute(
                PostChargeCommand(
                    accommodationId,
                    bookingId,
                    SURCHARGE,
                    EARLY_CHECK_IN,
                    bookingRoomId,
                    description,
                    1,
                    amount,
                    actor?.reference(),
                    originReservationId = bookingRoomId,
                ),
            )
        }
    }

    override fun replaceCheckoutCharges(
        accommodationId: String,
        bookingId: String,
        extras: List<CheckoutExtra>,
        lateSurcharges: List<CheckoutLateSurcharge>,
        lateSurchargeDescription: String,
        actor: BookingActorRef?,
    ): FolioSummary =
        bookingContext {
            replace.execute(
                ReplaceCheckoutChargesCommand(
                    accommodationId,
                    bookingId,
                    extras.map { CheckoutExtraLine(it.description, it.quantity, it.unitAmount, it.vat.name, it.bookingRoomId) },
                    lateSurcharges.map { CheckoutLateSurchargeLine(it.bookingRoomId, it.amount) },
                    lateSurchargeDescription,
                    actor?.reference(),
                ),
            )
        }.let { FolioSummary(it.folioId, it.status, it.vat, it.total, it.paid, it.balance) }

    override fun replaceLateSurcharges(
        accommodationId: String,
        bookingId: String,
        lateSurcharges: List<CheckoutLateSurcharge>,
        lateSurchargeDescription: String,
        actor: BookingActorRef?,
    ): FolioSummary =
        bookingContext {
            replace.execute(
                ReplaceCheckoutChargesCommand(
                    accommodationId,
                    bookingId,
                    emptyList(),
                    lateSurcharges.map { CheckoutLateSurchargeLine(it.bookingRoomId, it.amount) },
                    lateSurchargeDescription,
                    actor?.reference(),
                    lateOnly = true,
                ),
            )
        }.let { FolioSummary(it.folioId, it.status, it.vat, it.total, it.paid, it.balance) }

    override fun checkoutExtras(
        accommodationId: String,
        bookingId: String,
    ): Int =
        bookingContext {
            try {
                lines.execute(FolioQuery(accommodationId, bookingId)).charges.count { it.refType == CHECKOUT_EXTRA }
            } catch (failure: BillingOperationException) {
                if (failure.code != NOT_FOUND) throw failure
                0
            }
        }

    override fun releaseCheckoutCharges(
        accommodationId: String,
        bookingId: String,
        actor: BookingActorRef?,
    ): FolioSummary =
        bookingContext {
            replace.execute(
                ReplaceCheckoutChargesCommand(
                    accommodationId,
                    bookingId,
                    emptyList(),
                    emptyList(),
                    "",
                    actor?.reference(),
                    keepExtras = true,
                ),
            )
        }.let { FolioSummary(it.folioId, it.status, it.vat, it.total, it.paid, it.balance) }

    override fun postRoomLateCheckOut(
        accommodationId: String,
        bookingId: String,
        bookingRoomId: String,
        amount: Long,
        description: String,
        actor: BookingActorRef?,
    ) {
        bookingContext {
            post.execute(
                PostChargeCommand(
                    accommodationId,
                    bookingId,
                    SURCHARGE,
                    ROOM_LATE_CHECK_OUT,
                    bookingRoomId,
                    description,
                    1,
                    amount,
                    actor?.reference(),
                    originReservationId = bookingRoomId,
                ),
            )
        }
    }

    override fun reverseCheckIn(
        accommodationId: String,
        bookingId: String,
        bookingRoomId: String,
        checkedInAt: Instant,
        actor: BookingActorRef?,
    ): CheckInReversalCharges =
        bookingContext {
            reverse.execute(ReverseCheckInChargesCommand(accommodationId, bookingId, bookingRoomId, checkedInAt, actor?.reference()))
        }.let { CheckInReversalCharges(it.postedCharges, it.payments, it.reversedEarlyCheckIn) }

    override fun postRoomExtras(
        accommodationId: String,
        bookingId: String,
        bookingRoomId: String,
        extras: List<CheckoutExtra>,
        actor: BookingActorRef?,
    ) {
        bookingContext {
            extras.forEachIndexed { index, line ->
                post.execute(
                    PostChargeCommand(
                        accommodationId,
                        bookingId,
                        EXTRA,
                        ROOM_CHECKOUT_EXTRA,
                        "$bookingRoomId:${index + 1}",
                        line.description,
                        line.quantity,
                        line.unitAmount,
                        actor?.reference(),
                        vat = line.vat.name,
                        originReservationId = bookingRoomId,
                    ),
                )
            }
        }
    }

    override fun close(
        accommodationId: String,
        bookingId: String,
    ): Long = bookingContext { close.execute(CloseFolioCommand(accommodationId, bookingId)) }.balance

    private fun BookingActorRef.reference() = BillingActorReference(type, id)

    private companion object {
        const val SURCHARGE = "SURCHARGE"
        const val EARLY_CHECK_IN = "EARLY_CHECK_IN"
        const val ROOM_LATE_CHECK_OUT = "ROOM_LATE_CHECK_OUT"
        const val CHECKOUT_EXTRA = "CHECKOUT_EXTRA"
        const val EXTRA = "EXTRA"
        const val ROOM_CHECKOUT_EXTRA = "ROOM_CHECKOUT_EXTRA"
        const val NOT_FOUND = "BILLING_NOT_FOUND"
    }
}
