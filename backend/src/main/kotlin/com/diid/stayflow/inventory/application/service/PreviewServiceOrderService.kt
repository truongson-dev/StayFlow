package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.PreviewServiceOrderCommand
import com.diid.stayflow.inventory.application.port.inbound.PreviewServiceOrderUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.port.outbound.InventoryVatRates
import com.diid.stayflow.inventory.application.result.ServiceOrderPreviewResult
import com.diid.stayflow.inventory.domain.model.OrderType
import com.diid.stayflow.inventory.domain.model.ServiceOrder

/**
 * Read-only: a desk sale computes its amount here, so the screen and the cash line cannot round differently.
 * The draft is a walk-in the buyer's name is not needed for: the amount depends on the lines alone.
 */
class PreviewServiceOrderService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val desk: ServiceOrderDesk,
    private val vat: InventoryVatRates,
) : PreviewServiceOrderUseCase {
    override fun execute(command: PreviewServiceOrderCommand) =
        inventoryOperation {
            work.execute {
                val scope = access.require(command.accommodationId, InventoryPermission.ORDER_CREATE, write = true)
                val catalog = desk.catalog(scope, command.items)
                val draft =
                    ServiceOrder
                        .place(
                            "preview",
                            scope.id,
                            "preview",
                            OrderType.of(catalog.values.map { it.details.group }),
                            null,
                            "preview",
                            null,
                            null,
                            desk.price(scope, "preview", command.items, catalog),
                            scope.author(),
                            scope.now,
                        ).copy(vatPercent = vat.snapshotPercent(scope.id))
                ServiceOrderPreviewResult(draft.total, draft.guestTotal())
            }
        }
}
