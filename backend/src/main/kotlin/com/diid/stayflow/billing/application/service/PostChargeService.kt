package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.PostChargeCommand
import com.diid.stayflow.billing.application.port.inbound.PostChargeUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.port.outbound.BillingVatRates
import com.diid.stayflow.billing.application.result.PostedChargeResult
import com.diid.stayflow.billing.domain.exception.conflict
import com.diid.stayflow.billing.domain.exception.invalidField
import com.diid.stayflow.billing.domain.model.BillingActorRef
import com.diid.stayflow.billing.domain.model.ChargeRef
import com.diid.stayflow.billing.domain.model.ChargeType
import com.diid.stayflow.billing.domain.model.ExtraVat
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.MoneyKind
import com.diid.stayflow.billing.domain.model.ServiceRevenueEntry
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import java.util.UUID

class PostChargeService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val folios: FolioRepository,
    private val vatRates: BillingVatRates,
    private val reservations: ReservationFolios,
) : PostChargeUseCase {
    override fun execute(command: PostChargeCommand) =
        billingOperation {
            work.execute {
                val type = ChargeType.parse(command.type)
                if (type !in POSTABLE) invalidField("type", "$type lines are not posted through this port")
                val ref =
                    when {
                        command.refType == null && command.refId == null -> null
                        command.refType != null && command.refId != null -> ChargeRef(command.refType, command.refId)
                        else -> invalidField("refId", "refType and refId are sent together")
                    }
                val actor = command.actor?.let { BillingActorRef(it.type, it.id) }
                val scope = access.system(command.accommodationId, write = true, actor = actor)
                val room = command.reservationId ?: command.originReservationId
                if (type == ChargeType.SERVICE && room == null) command.bookingId?.let { reservations.requireRoomNamed(scope.id, it) }
                val state = reservations.target(scope.id, command.bookingId, room, MoneyKind.of(type) ?: MoneyKind.STAY, scope.now)
                val folio = state.folio
                val stored = ref?.let { folios.findCharge(scope.id, folio.id, type, it) }
                if (stored != null) {
                    if (command.reservationId != null && stored.originReservationId != command.reservationId) {
                        conflict("Charge belongs to another consuming reservation", "BILLING_CHARGE_ORIGIN_CONFLICT")
                    }
                    return@execute PostedChargeResult(stored.result(), false, ledger.state(folio).balanceResult())
                }
                folio.requireOpen()
                val vat =
                    when {
                        !type.subjectToVat -> null
                        command.vat != null -> ExtraVat.parse(command.vat, "vat").percent(vatRates.percent(scope.id))
                        command.hasVat -> if (command.fixedVat != null) command.fixedVat.percent else vatRates.percent(scope.id)
                        else -> null
                    }
                val charge =
                    FolioCharge.post(
                        UUID.randomUUID().toString(),
                        folio,
                        type,
                        command.description,
                        command.quantity,
                        command.unitAmount,
                        vat,
                        ref,
                        actor,
                        scope.now,
                        originReservationId = reservations.originOf(state, room),
                    )
                reservations.requireInvoiceChanges(state, state.charges + charge)
                folios.insertCharge(charge)
                if (type == ChargeType.SERVICE) {
                    ServiceRevenueEntry.change(UUID.randomUUID().toString(), null, charge, scope.now)?.let(folios::appendServiceRevenue)
                }
                PostedChargeResult(charge.result(), true, ledger.state(folio).balanceResult())
            }
        }

    private companion object {
        val POSTABLE = setOf(ChargeType.SURCHARGE, ChargeType.SERVICE, ChargeType.EXTRA, ChargeType.CANCELLATION_FEE)
    }
}
