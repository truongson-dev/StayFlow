package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.CancelServiceOrderCommand
import com.diid.stayflow.inventory.application.port.inbound.CancelServiceOrderUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryAudit
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuditEvent
import com.diid.stayflow.inventory.application.port.outbound.InventoryTasks
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.domain.model.OrderStatus

/**
 * Reception may cancel a guest order too: an order not yet served first withdraws its delivery task, locking the task
 * before the order as completing the task does, then returns the goods it held.
 */
class CancelServiceOrderService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val book: ServiceOrderBook,
    private val desk: ServiceOrderDesk,
    private val tasks: InventoryTasks,
    private val views: ServiceOrderViews,
    private val audit: InventoryAudit,
) : CancelServiceOrderUseCase {
    override fun execute(command: CancelServiceOrderCommand) =
        inventoryOperation {
            work.execute {
                val scope = access.require(command.accommodationId, InventoryPermission.ORDER_UPDATE, write = true)
                val read = book.find(scope, command.orderId)
                read.cancel(command.reason, scope.now)
                read.guest?.takeIf { read.status != OrderStatus.SERVED }?.let { tasks.withdraw(scope.id, it.taskId, scope.author()) }
                val stored = book.lock(scope, command.orderId)
                val cancelled = stored.cancel(command.reason, scope.now)
                desk.cancel(scope, stored, cancelled, command.stockDisposition?.toDomain())
                book.save(cancelled, stored)
                audit.record(
                    InventoryAuditEvent(
                        scope.id,
                        "service.order.cancelled",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "service_order",
                        cancelled.id,
                        scope.now,
                        before = stored.auditSnapshot(),
                        after = cancelled.auditSnapshot(),
                        links = cancelled.auditLinks(),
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
                                }.orEmpty(),
                        reason = command.reason,
                    ),
                )
                views.result(scope, cancelled)
            }
        }
}
