package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.ReplaceReservationCheckoutExtrasCommand
import com.diid.stayflow.billing.application.port.inbound.ReplaceReservationCheckoutExtrasUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingStays
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.port.outbound.BillingVatRates
import com.diid.stayflow.billing.domain.exception.conflict
import com.diid.stayflow.billing.domain.exception.invalidField
import com.diid.stayflow.billing.domain.exception.missing
import com.diid.stayflow.billing.domain.model.BillingActorRef
import com.diid.stayflow.billing.domain.model.ChargeRef
import com.diid.stayflow.billing.domain.model.ChargeType
import com.diid.stayflow.billing.domain.model.ExtraVat
import com.diid.stayflow.billing.domain.model.FolioBalance
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.MoneyKind
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import java.util.UUID

/** Re-recordable consumed extras: stable source identities and captured tax survive retries. */
class ReplaceReservationCheckoutExtrasService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val accounts: ReservationFolios,
    private val folios: FolioRepository,
    private val stays: BillingStays,
    private val vat: BillingVatRates,
) : ReplaceReservationCheckoutExtrasUseCase {
    override fun execute(command: ReplaceReservationCheckoutExtrasCommand) =
        billingOperation {
            work.execute {
                if (command.extras.size > 100) invalidField("extras", "At most 100 checkout extras")
                val scope = access.system(command.accommodationId, write = true)
                val stay = stays.find(scope.id, command.reservationId) ?: missing("Reservation not found")
                if (stay.status != "IN_HOUSE") conflict("Extras require an in-house reservation", "BILLING_RESERVATION_SETTLED")
                val state = accounts.state(scope.id, command.reservationId, MoneyKind.SERVICE, lock = true)
                state.folio.requireOpen()
                val prefix = "${command.reservationId}:"
                val old =
                    state.charges.filter {
                        it.type == ChargeType.EXTRA && it.ref?.type == ChargeRef.ROOM_CHECKOUT_EXTRA &&
                            it.ref.id.startsWith(prefix)
                    }
                if (old.isNotEmpty()) access.require(scope.id, BillingPermission.FOLIO_READ, write = true)
                val rate = vat.percent(scope.id)
                val next =
                    command.extras.mapIndexed { index, line ->
                        val treatment = ExtraVat.parse(line.vat, "extras[$index].vat")
                        if (line.unitAmount < 0) invalidField("extras[$index].unitAmount", "Extra amount must not be negative")
                        val ref = ChargeRef(ChargeRef.ROOM_CHECKOUT_EXTRA, "$prefix${index + 1}")
                        val before = old.singleOrNull { it.ref == ref }
                        val percent =
                            when {
                                treatment == ExtraVat.NONE -> null
                                treatment == ExtraVat.HOTEL_RATE && before?.vatPercent != null -> before.vatPercent
                                treatment == ExtraVat.FULL_RATE && before?.vatPercent == ExtraVat.STANDARD_PERCENT -> before.vatPercent
                                else -> treatment.percent(rate)
                            }
                        FolioCharge
                            .post(
                                before?.id ?: UUID.randomUUID().toString(),
                                state.folio,
                                ChargeType.EXTRA,
                                line.description,
                                line.quantity,
                                line.unitAmount,
                                percent,
                                ref,
                                BillingActorRef(command.actor.type, command.actor.id),
                                before?.createdAt ?: scope.now,
                                before?.originReservationId ?: command.reservationId,
                            ).let { charge ->
                                if (before != null && same(before, charge)) before else charge.copy(updatedAt = scope.now)
                            }
                    }
                if (old.size == next.size && old.zip(next).all { same(it.first, it.second) }) return@execute state.balanceResult()
                val oldIds = old.map { it.id }.toSet()
                val nextCharges = state.charges.filter { it.id !in oldIds } + next
                FolioBalance.requireSupportedAmounts(nextCharges, state.funds)
                accounts.requireInvoiceChanges(state, nextCharges)
                next.forEach { charge -> if (charge.id in oldIds) folios.updateCharge(charge) else folios.insertCharge(charge) }
                folios.deleteChargesById(scope.id, state.folio.id, oldIds - next.map { it.id }.toSet())
                state.with(charges = folios.charges(scope.id, state.folio.id)).balanceResult()
            }
        }

    private fun same(
        a: FolioCharge,
        b: FolioCharge,
    ) = a.id == b.id && a.description == b.description && a.quantity == b.quantity &&
        a.unitAmount == b.unitAmount && a.amount == b.amount && a.vatPercent == b.vatPercent && a.vatAmount == b.vatAmount && a.ref == b.ref
}
