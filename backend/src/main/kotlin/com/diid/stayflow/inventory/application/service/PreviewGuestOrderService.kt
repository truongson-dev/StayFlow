package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.PreviewGuestOrderCommand
import com.diid.stayflow.inventory.application.port.inbound.PreviewGuestOrderUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.port.outbound.InventoryVatRates
import com.diid.stayflow.inventory.application.result.GuestOrderPreviewResult
import com.diid.stayflow.inventory.domain.exception.conflict
import com.diid.stayflow.inventory.domain.model.ItemType
import com.diid.stayflow.inventory.domain.model.OrderType
import com.diid.stayflow.inventory.domain.model.ServiceOrder

/** Read-only snapshot. Placement still rechecks live stock and accepts only the total the guest confirmed when provided. */
class PreviewGuestOrderService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val desk: ServiceOrderDesk,
    private val vat: InventoryVatRates,
) : PreviewGuestOrderUseCase {
    override fun execute(command: PreviewGuestOrderCommand) =
        inventoryOperation {
            work.execute {
                // Apply the placement eligibility checks, without acquiring stock locks or issuing any write.
                val guest = access.guest(command.accommodationId, write = true, ordering = true)
                val scope = guest.scope
                val stay = desk.reservation(scope, guest.reservationId)
                val catalog = desk.catalog(scope, command.items)
                val draft =
                    ServiceOrder
                        .place(
                            "preview",
                            scope.id,
                            "preview",
                            OrderType.of(catalog.values.map { it.details.group }),
                            stay.booking,
                            null,
                            null,
                            null,
                            desk.price(scope, "preview", command.items, catalog),
                            scope.author(),
                            scope.now,
                            reservationId = guest.reservationId,
                        ).copy(vatPercent = vat.percent(scope.id))
                draft.quantities().forEach { (id, qty) ->
                    val item = catalog.getValue(id)
                    if (item.type == ItemType.GOODS && qty > item.stock) {
                        conflict(
                            "Requested quantity exceeds current stock",
                            ServiceOrderDesk.STOCK_SHORT,
                            mapOf("itemId" to id, "stock" to item.stock, "qtyDelta" to -qty),
                        )
                    }
                }
                GuestOrderPreviewResult(draft.items.map { it.guestResult(draft.vatPercent ?: 0) }, draft.guestTotal())
            }
        }
}
