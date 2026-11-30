package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.inbound.ListPendingGuestCashUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.query.PendingGuestCashQuery

class ListPendingGuestCashService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val pending: PendingGuestCash,
) : ListPendingGuestCashUseCase {
    override fun execute(query: PendingGuestCashQuery) =
        inventoryOperation {
            work.execute {
                val scope = access.require(query.accommodationId, InventoryPermission.ORDER_READ)
                pending.list(scope, query.bookingId, query.reservationId)
            }
        }
}
