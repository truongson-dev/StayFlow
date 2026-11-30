package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.port.inbound.RequireBookingChargeRoomUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.query.FolioQuery

/** Reads without the folio lock, so a serve-now order keeps its stock -> folio lock order. */
class RequireBookingChargeRoomService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val accounts: ReservationFolios,
) : RequireBookingChargeRoomUseCase {
    override fun execute(query: FolioQuery) =
        billingOperation {
            work.execute {
                val scope = access.system(query.accommodationId, write = false)
                accounts.requireRoomNamed(scope.id, query.bookingId)
            }
        }
}
