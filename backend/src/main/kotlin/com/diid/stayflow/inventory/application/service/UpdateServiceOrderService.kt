package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.UpdateServiceOrderCommand
import com.diid.stayflow.inventory.application.port.inbound.UpdateServiceOrderUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryAudit
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuditEvent
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.domain.model.OrderStatus

/** Existing accepted prices survive quantity edits; a served booking order reconciles stock separately from its folio credit. */
class UpdateServiceOrderService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val book: ServiceOrderBook,
    private val desk: ServiceOrderDesk,
    private val views: ServiceOrderViews,
    private val audit: InventoryAudit,
) : UpdateServiceOrderUseCase {
    override fun execute(command: UpdateServiceOrderCommand) =
        inventoryOperation {
            work.execute {
                val scope = access.require(command.accommodationId, InventoryPermission.ORDER_UPDATE, write = true)
                val stored = book.lock(scope, command.orderId)
                stored.requireDeskManaged()
                stored.requireVersion(command.version)
                val items =
                    command.items?.let { requested ->
                        stored.priceRevision(
                            requested.map {
                                com.diid.stayflow.inventory.domain.model
                                    .OrderItemInput(it.itemId, it.qty)
                            },
                            desk.catalog(scope, requested),
                            scope.now,
                            {
                                java.util.UUID
                                    .randomUUID()
                                    .toString()
                            },
                        )
                    }
                val revised = stored.revise(command.note.or(stored.note), items, scope.now)
                val disposition = command.stockDisposition?.toDomain()
                if (stored.status == OrderStatus.SERVED) {
                    desk.reviseServed(scope, stored, revised, disposition)
                } else if (disposition != null) {
                    com.diid.stayflow.inventory.domain.exception.invalidField(
                        "stockDisposition",
                        "Only served goods need a physical disposition",
                    )
                }
                book.save(revised, stored, replaceItems = items != null)
                audit.record(
                    InventoryAuditEvent(
                        scope.id,
                        "service.order.updated",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "service_order",
                        revised.id,
                        scope.now,
                        before = stored.auditSnapshot(),
                        after = revised.auditSnapshot(),
                        links = revised.auditLinks(),
                        details =
                            command.stockDisposition
                                ?.let { disposition ->
                                    mapOf(
                                        "stockDisposition" to
                                            disposition.items.map {
                                                mapOf(
                                                    "itemId" to it.itemId,
                                                    "returnedQty" to it.returnedQty,
                                                    "consumedQty" to it.consumedQty,
                                                    "wastedQty" to it.wastedQty,
                                                )
                                            },
                                        "stockReason" to disposition.reason,
                                    )
                                }.orEmpty() +
                                mapOf("noteChanged" to (stored.note != revised.note)),
                    ),
                )
                views.result(scope, revised)
            }
        }
}
