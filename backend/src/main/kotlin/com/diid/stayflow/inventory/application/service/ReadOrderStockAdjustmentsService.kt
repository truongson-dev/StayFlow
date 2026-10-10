package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.inbound.ReadOrderStockAdjustmentsUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.query.InventoryRecordQuery
import com.diid.stayflow.inventory.application.result.InventoryActorResult
import com.diid.stayflow.inventory.application.result.OrderStockAdjustmentResult
import com.diid.stayflow.inventory.domain.port.outbound.CatalogItemRepository
import com.diid.stayflow.inventory.domain.port.outbound.OrderStockAdjustmentRepository

class ReadOrderStockAdjustmentsService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val book: ServiceOrderBook,
    private val adjustments: OrderStockAdjustmentRepository,
    private val items: CatalogItemRepository,
) : ReadOrderStockAdjustmentsUseCase {
    override fun execute(query: InventoryRecordQuery) =
        inventoryOperation {
            work.execute {
                val scope = access.require(query.accommodationId, InventoryPermission.ORDER_READ)
                book.find(scope, query.id)
                val facts = adjustments.list(scope.id, query.id)
                val ids = facts.flatMap { it.disposition.items }.map { it.itemId }.toSet()
                val catalog = items.findAll(scope.id, ids).associateBy { it.id }
                facts.flatMap { fact ->
                    fact.disposition.items.map { line ->
                        OrderStockAdjustmentResult(
                            fact.orderVersion,
                            line.itemId,
                            catalog[line.itemId]?.details?.name ?: line.itemId,
                            line.returnedQty,
                            line.consumedQty,
                            line.wastedQty,
                            fact.disposition.reason,
                            InventoryActorResult(fact.actor.type, fact.actor.id),
                            fact.occurredAt,
                        )
                    }
                }
            }
        }
}
