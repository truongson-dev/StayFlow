package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.ReservationChargeCommand
import com.diid.stayflow.billing.application.port.inbound.PriceReservationUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.port.outbound.BillingVatRates
import com.diid.stayflow.billing.domain.exception.invalidField
import com.diid.stayflow.billing.domain.model.BillingActorRef
import com.diid.stayflow.billing.domain.model.ChargeRef
import com.diid.stayflow.billing.domain.model.ChargeType
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.MoneyKind
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import java.util.UUID

class PriceReservationService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val accounts: ReservationFolios,
    private val folios: FolioRepository,
    private val vat: BillingVatRates,
) : PriceReservationUseCase {
    override fun execute(command: ReservationChargeCommand) =
        billingOperation {
            work.execute {
                val actor = BillingActorRef(command.actor.type, command.actor.id)
                val scope = access.system(command.accommodationId, write = true, actor = actor)
                val state = accounts.state(scope.id, command.reservationId, MoneyKind.STAY, lock = true)
                state.folio.requireOpen()
                val type = ChargeType.parse(command.type)
                if (type !in setOf(ChargeType.ROOM, ChargeType.SURCHARGE) ||
                    command.amount < 0
                ) {
                    invalidField("amount", "Expected a quoted stay amount")
                }
                if (type == ChargeType.SURCHARGE && command.refType !in setOf(ChargeRef.EARLY_CHECK_IN, ChargeRef.LATE_CHECK_OUT)) {
                    invalidField("refType", "Unknown stay surcharge")
                }
                val old =
                    if (type == ChargeType.ROOM) {
                        state.charges.singleOrNull {
                            it.type == type && it.ref?.id == command.reservationId &&
                                it.ref.type in setOf("RESERVATION", ChargeRef.BOOKING_ROOM)
                        }
                    } else {
                        folios.findCharge(scope.id, state.folio.id, type, ChargeRef(command.refType, command.reservationId))
                    }
                val ref = old?.ref ?: ChargeRef(command.refType, command.reservationId)
                if (old == null && type == ChargeType.SURCHARGE && command.amount == 0L) return@execute state.balanceResult()
                val charge =
                    FolioCharge.post(
                        old?.id ?: UUID.randomUUID().toString(),
                        state.folio,
                        type,
                        command.description,
                        1,
                        command.amount,
                        if (old !=
                            null
                        ) {
                            old.vatPercent
                        } else {
                            vat.percent(scope.id)
                        },
                        ref,
                        actor,
                        old?.createdAt ?: scope.now,
                        old?.originReservationId ?: command.reservationId,
                    )
                if (old != null && old.amount == charge.amount && old.vatAmount == charge.vatAmount) return@execute state.balanceResult()
                accounts.requireInvoiceChanges(state, state.charges.filter { it.id != charge.id } + charge)
                if (old == null) folios.insertCharge(charge) else folios.updateCharge(charge.copy(updatedAt = scope.now))
                state.with(charges = folios.charges(scope.id, state.folio.id)).balanceResult()
            }
        }
}
