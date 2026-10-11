package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.command.BillingActorReference
import com.diid.stayflow.billing.application.command.CancelFolioCommand
import com.diid.stayflow.billing.application.command.DiscountChargeLine
import com.diid.stayflow.billing.application.command.OpenFolioCommand
import com.diid.stayflow.billing.application.command.PostChargeCommand
import com.diid.stayflow.billing.application.command.ReinstateFolioCommand
import com.diid.stayflow.billing.application.command.ReinstateFolioRoomCommand
import com.diid.stayflow.billing.application.command.ReplaceRoomChargesCommand
import com.diid.stayflow.billing.application.command.RoomChargeLine
import com.diid.stayflow.billing.application.command.RoomFeesQuery
import com.diid.stayflow.billing.application.command.TransferClosedBalanceCommand
import com.diid.stayflow.billing.application.port.inbound.CancelFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.OpenFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.PostChargeUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadFolioBalanceUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadRoomFeesUseCase
import com.diid.stayflow.billing.application.port.inbound.ReinstateFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.ReplaceRoomChargesUseCase
import com.diid.stayflow.billing.application.port.inbound.TransferClosedBalanceUseCase
import com.diid.stayflow.billing.application.query.FolioQuery
import com.diid.stayflow.billing.application.result.BillingOperationException
import com.diid.stayflow.booking.application.port.outbound.BookingDebtor
import com.diid.stayflow.booking.application.port.outbound.BookingFolios
import com.diid.stayflow.booking.application.port.outbound.CancelledFolio
import com.diid.stayflow.booking.application.port.outbound.FolioSummary
import com.diid.stayflow.booking.application.port.outbound.RoomCharge
import com.diid.stayflow.booking.domain.model.BookingActorRef
import java.time.Instant

/** Billing's system ports; writes join the booking transaction. */
class BillingBookingFoliosAdapter(
    private val preview: com.diid.stayflow.billing.application.port.inbound.PreviewRoomChargesUseCase,
    private val open: OpenFolioUseCase,
    private val replace: ReplaceRoomChargesUseCase,
    private val cancel: CancelFolioUseCase,
    private val balance: ReadFolioBalanceUseCase,
    private val post: PostChargeUseCase,
    private val roomFees: ReadRoomFeesUseCase,
    private val reinstate: ReinstateFolioUseCase,
    private val transferClosedBalance: TransferClosedBalanceUseCase,
) : BookingFolios {
    override fun previewRoomCharges(
        accommodationId: String,
        bookingId: String,
        rooms: List<RoomCharge>,
        discount: Long,
        cancellationFees: List<RoomCharge>,
    ): FolioSummary =
        bookingContext {
            preview
                .preview(
                    ReplaceRoomChargesCommand(
                        accommodationId,
                        bookingId,
                        rooms.map { RoomChargeLine(it.bookingRoomId, it.description, it.amount) },
                        if (discount > 0) DiscountChargeLine(DISCOUNT, discount) else null,
                    ),
                    cancellationFees.map { RoomChargeLine(it.bookingRoomId, it.description, it.amount) },
                ).let { FolioSummary(it.folioId, it.status, it.vat, it.total, it.paid, it.balance) }
        }

    override fun open(
        accommodationId: String,
        bookingId: String,
    ) {
        bookingContext { open.execute(OpenFolioCommand(accommodationId, bookingId)) }
    }

    override fun replaceRoomCharges(
        accommodationId: String,
        bookingId: String,
        rooms: List<RoomCharge>,
        discount: Long,
        discountDescription: String?,
    ) {
        bookingContext {
            replace.execute(
                ReplaceRoomChargesCommand(
                    accommodationId,
                    bookingId,
                    rooms.map { RoomChargeLine(it.bookingRoomId, it.description, it.amount) },
                    if (discount > 0) DiscountChargeLine(discountDescription ?: DISCOUNT, discount) else null,
                ),
            )
        }
    }

    override fun cancel(
        accommodationId: String,
        bookingId: String,
        keepPaid: Boolean,
        feeDescription: String,
        actor: BookingActorRef?,
    ): CancelledFolio =
        bookingContext {
            cancel.execute(CancelFolioCommand(accommodationId, bookingId, keepPaid, feeDescription, actor?.reference()))
        }.let { CancelledFolio(it.kept, it.balance.balance) }

    override fun transferOwed(
        accommodationId: String,
        bookingId: String,
        owed: Long,
        debtor: BookingDebtor,
        actor: BookingActorRef?,
    ) {
        bookingContext {
            transferClosedBalance.execute(
                TransferClosedBalanceCommand(accommodationId, bookingId, owed, debtor.name, debtor.phone, debtor.email, actor?.reference()),
            )
        }
    }

    override fun roomFees(
        accommodationId: String,
        bookingId: String,
        rooms: Map<String, Long>,
        remaining: Long,
    ): Map<String, Long> = bookingContext { roomFees.execute(RoomFeesQuery(accommodationId, bookingId, rooms, remaining)) }

    override fun postRoomFee(
        accommodationId: String,
        bookingId: String,
        bookingRoomId: String,
        fee: Long,
        description: String,
        actor: BookingActorRef?,
    ) {
        bookingContext {
            post.execute(
                PostChargeCommand(
                    accommodationId,
                    bookingId,
                    CANCELLATION_FEE,
                    BOOKING_ROOM,
                    bookingRoomId,
                    description,
                    1,
                    fee,
                    actor?.reference(),
                    originReservationId = bookingRoomId,
                ),
            )
        }
    }

    override fun reinstate(
        accommodationId: String,
        bookingId: String,
        bookingRoomIds: Set<String>,
        noShowAt: Instant,
        actor: BookingActorRef,
    ): Long =
        bookingContext {
            reinstate.execute(ReinstateFolioCommand(accommodationId, bookingId, noShowAt, actor.reference(), bookingRoomIds))
        }.reversedFee

    override fun reinstateRoom(
        accommodationId: String,
        bookingId: String,
        bookingRoomId: String,
        noShowAt: Instant,
        actor: BookingActorRef,
    ): Long =
        bookingContext {
            reinstate.execute(ReinstateFolioRoomCommand(accommodationId, bookingId, bookingRoomId, noShowAt, actor.reference()))
        }.reversedFee

    override fun current(
        accommodationId: String,
        bookingId: String,
        lock: Boolean,
    ): FolioSummary =
        bookingContext { balance.execute(FolioQuery(accommodationId, bookingId, lock)) }
            .let { FolioSummary(it.folioId, it.status, it.vat, it.total, it.paid, it.balance) }

    /** Called outside booking transactions only: a missing folio is a normal answer here, not a failure. */
    override fun summary(
        accommodationId: String,
        bookingId: String,
    ): FolioSummary? =
        bookingContext {
            try {
                balance.execute(FolioQuery(accommodationId, bookingId))
            } catch (failure: BillingOperationException) {
                if (failure.code != NOT_FOUND) throw failure
                null
            }
        }?.let { FolioSummary(it.folioId, it.status, it.vat, it.total, it.paid, it.balance) }

    private fun BookingActorRef.reference() = BillingActorReference(type, id)

    private companion object {
        const val CANCELLATION_FEE = "CANCELLATION_FEE"
        const val BOOKING_ROOM = "BOOKING_ROOM"
        const val DISCOUNT = "Giảm giá voucher"
        const val NOT_FOUND = "BILLING_NOT_FOUND"
    }
}
