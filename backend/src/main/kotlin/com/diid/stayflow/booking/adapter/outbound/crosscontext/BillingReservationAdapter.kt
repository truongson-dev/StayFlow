package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.command.BillingActorReference
import com.diid.stayflow.billing.application.command.CheckoutExtraLine
import com.diid.stayflow.billing.application.command.FinishGroupFoliosCommand
import com.diid.stayflow.billing.application.command.OpenReservationFolioCommand
import com.diid.stayflow.billing.application.command.ReplaceReservationCheckoutExtrasCommand
import com.diid.stayflow.billing.application.command.ReservationChargeCommand
import com.diid.stayflow.billing.application.command.SettleReservationCommand
import com.diid.stayflow.billing.application.port.inbound.CheckReservationSettlementUseCase
import com.diid.stayflow.billing.application.port.inbound.FinishGroupFoliosUseCase
import com.diid.stayflow.billing.application.port.inbound.FinishReservationFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.OpenReservationFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.PriceReservationUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadCheckoutSettlementsUseCase
import com.diid.stayflow.billing.application.port.inbound.ReplaceReservationCheckoutExtrasUseCase
import com.diid.stayflow.billing.application.port.inbound.SettleReservationUseCase
import com.diid.stayflow.booking.application.port.outbound.CheckoutExtra
import com.diid.stayflow.booking.application.port.outbound.CheckoutSettlements
import com.diid.stayflow.booking.application.port.outbound.ReservationBilling
import com.diid.stayflow.booking.application.port.outbound.ReservationSettlement
import com.diid.stayflow.booking.domain.model.BookingActorRef

class BillingReservationAdapter(
    private val open: OpenReservationFolioUseCase,
    private val price: PriceReservationUseCase,
    private val settle: SettleReservationUseCase,
    private val check: CheckReservationSettlementUseCase,
    private val finish: FinishReservationFolioUseCase,
    private val group: FinishGroupFoliosUseCase,
    private val extras: ReplaceReservationCheckoutExtrasUseCase,
    private val checkout: ReadCheckoutSettlementsUseCase,
) : ReservationBilling {
    override fun replaceCheckoutExtras(
        accommodationId: String,
        reservationId: String,
        extras: List<CheckoutExtra>,
        actor: BookingActorRef,
    ) {
        bookingContext {
            this.extras.execute(
                ReplaceReservationCheckoutExtrasCommand(
                    accommodationId,
                    reservationId,
                    extras.map { CheckoutExtraLine(it.description, it.quantity, it.unitAmount, it.vat.name) },
                    BillingActorReference(actor.type, actor.id),
                ),
            )
        }
    }

    override fun checkoutSettlements(
        accommodationId: String,
        reservationIds: Set<String>,
        bookingIds: Set<String>,
    ) = bookingContext {
        val facts = checkout.read(accommodationId, reservationIds, bookingIds)
        CheckoutSettlements(
            facts.reservations.mapValues { (_, it) -> ReservationSettlement(it.folioId, it.balance, it.mustSettle, it.reservationId) },
            facts.bookingBalances,
        )
    }

    override fun settlement(
        accommodationId: String,
        reservationId: String,
    ) = bookingContext {
        check.execute(SettleReservationCommand(accommodationId, reservationId)).let {
            ReservationSettlement(it.folioId, it.balance, it.mustSettle, it.reservationId)
        }
    }

    override fun finish(
        accommodationId: String,
        reservationId: String,
    ) {
        bookingContext { finish.execute(SettleReservationCommand(accommodationId, reservationId)) }
    }

    override fun finishGroup(
        accommodationId: String,
        bookingId: String,
    ) {
        bookingContext { group.execute(FinishGroupFoliosCommand(accommodationId, bookingId)) }
    }

    override fun open(
        accommodationId: String,
        reservationId: String,
        sharedFolioId: String?,
    ): String =
        bookingContext {
            open.execute(OpenReservationFolioCommand(accommodationId, reservationId, sharedFolioId)).folioId
        }

    override fun roomCharge(
        accommodationId: String,
        reservationId: String,
        description: String,
        amount: Long,
        actor: BookingActorRef,
    ) {
        bookingContext {
            price.execute(
                ReservationChargeCommand(
                    accommodationId,
                    reservationId,
                    "ROOM",
                    description,
                    amount,
                    BillingActorReference(actor.type, actor.id),
                ),
            )
        }
    }

    override fun requireSettled(
        accommodationId: String,
        reservationId: String,
    ) {
        bookingContext { settle.execute(SettleReservationCommand(accommodationId, reservationId)) }
    }

    override fun surcharge(
        accommodationId: String,
        reservationId: String,
        amount: Long,
        early: Boolean,
        actor: BookingActorRef,
    ) {
        bookingContext {
            price.execute(
                ReservationChargeCommand(
                    accommodationId,
                    reservationId,
                    "SURCHARGE",
                    if (early) "Phụ thu nhận phòng sớm" else "Phụ thu trả phòng muộn",
                    amount,
                    BillingActorReference(actor.type, actor.id),
                    if (early) "EARLY_CHECK_IN" else "LATE_CHECK_OUT",
                ),
            )
        }
    }
}
