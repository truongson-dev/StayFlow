package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.command.OpenReservationFolioCommand
import com.diid.stayflow.billing.application.port.inbound.OpenReservationFolioUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingLocks
import com.diid.stayflow.billing.application.port.outbound.BillingStays
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.domain.exception.conflict
import com.diid.stayflow.billing.domain.exception.missing
import com.diid.stayflow.billing.domain.model.Folio
import com.diid.stayflow.billing.domain.model.FolioReservation
import com.diid.stayflow.billing.domain.model.MoneyKind
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import com.diid.stayflow.billing.domain.port.outbound.ReservationFolioRepository
import java.util.UUID

class OpenReservationFolioService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val ledger: FolioLedger,
    private val folios: FolioRepository,
    private val members: ReservationFolioRepository,
    private val stays: BillingStays,
    private val locks: BillingLocks,
    private val accounts: ReservationFolios,
) : OpenReservationFolioUseCase {
    override fun execute(command: OpenReservationFolioCommand) =
        billingOperation {
            work.execute {
                val scope = access.system(command.accommodationId, write = true)
                locks.acquire(scope.id, "billing:reservation:${command.reservationId}")
                val stay = stays.find(scope.id, command.reservationId) ?: missing("Reservation not found")
                val existing = members.find(scope.id, stay.id, MoneyKind.STAY)
                if (existing != null) {
                    if (command.sharedFolioId != null && command.sharedFolioId != existing.folioId) {
                        conflict("Reservation already belongs to another folio", "BILLING_RESERVATION_FOLIO_CONFLICT")
                    }
                    return@execute ledger.byId(scope.id, existing.folioId).balanceResult()
                }
                if (stay.bookingId != null) {
                    val booked = ledger.folios(scope.id, stay.bookingId, lock = true).ifEmpty { missing("Folio not found") }
                    if (command.sharedFolioId != null && booked.none { it.id == command.sharedFolioId }) {
                        conflict("Use the booked reservation's account", "BILLING_RESERVATION_FOLIO_CONFLICT")
                    }
                    accounts.join(scope.id, stay.bookingId, stay.id, scope.now)
                    return@execute accounts.state(scope.id, stay.id, MoneyKind.STAY).balanceResult()
                }
                val folio =
                    if (command.sharedFolioId != null) {
                        ledger.byId(scope.id, command.sharedFolioId, lock = true).folio
                    } else {
                        Folio.open(UUID.randomUUID().toString(), scope.id, null, scope.now, stay.id).also(folios::insert)
                    }
                folio.requireOpen()
                MoneyKind.entries.forEach { accounts.attach(FolioReservation(scope.id, folio.id, stay.id, it)) }
                ledger.state(folio).balanceResult()
            }
        }
}
