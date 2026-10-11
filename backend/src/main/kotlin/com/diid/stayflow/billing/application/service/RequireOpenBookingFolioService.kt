package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.port.inbound.RequireOpenBookingFolioUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingBookings
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.query.FolioQuery
import com.diid.stayflow.billing.domain.exception.missing
import com.diid.stayflow.billing.domain.model.BillingAccountStatus
import com.diid.stayflow.billing.domain.model.FolioStatus
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository

class RequireOpenBookingFolioService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val folios: FolioRepository,
    private val bookings: BillingBookings,
) : RequireOpenBookingFolioUseCase {
    override fun execute(query: FolioQuery) =
        billingOperation {
            work.execute {
                val scope = access.system(query.accommodationId, write = true)
                val all = folios.forBooking(scope.id, query.bookingId, lock = true)
                if (all.isEmpty()) {
                    // Imported pre-arrival staging may precede its financial account. Do not fabricate a ledger to read it.
                    val booking = bookings.find(scope.id, query.bookingId) ?: missing("Booking not found")
                    if (booking.status !in setOf(BillingAccountStatus.HOLD, BillingAccountStatus.CONFIRMED)) missing("Folio not found")
                } else if (all.none { it.status == FolioStatus.OPEN }) {
                    all.first().requireOpen()
                }
            }
        }
}
