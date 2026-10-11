package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.inbound.ReadPendingGuestCashUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.query.PendingGuestCashQuery

class ReadPendingGuestCashService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val pending: PendingGuestCash,
) : ReadPendingGuestCashUseCase {
    override fun execute(query: PendingGuestCashQuery) =
        inventoryOperation {
            work.execute { pending.list(access.system(query.accommodationId), query.bookingId, query.reservationId) }
        }
}
