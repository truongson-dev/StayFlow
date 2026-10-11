package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.GuestOrderTaskCommand
import com.diid.stayflow.inventory.application.port.inbound.CancelGuestOrderUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryAudit
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuditEvent
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.domain.model.InventoryActorRef
import com.diid.stayflow.inventory.domain.model.OrderStatus
import com.diid.stayflow.inventory.domain.port.outbound.ServiceOrderRepository

class CancelGuestOrderService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val orders: ServiceOrderRepository,
    private val book: ServiceOrderBook,
    private val desk: ServiceOrderDesk,
    private val audit: InventoryAudit,
) : CancelGuestOrderUseCase {
    override fun execute(command: GuestOrderTaskCommand) =
        inventoryOperation {
            work.execute {
                val scope = access.system(command.accommodationId, InventoryActorRef(command.actorType, command.actorId))
                val stored = orders.findByTask(scope.id, command.taskId, lock = true) ?: return@execute
                if (stored.status == OrderStatus.CANCELLED) return@execute
                val cancelled = stored.cancel(command.reason ?: REASON, scope.now)
                desk.cancel(scope, stored, cancelled)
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
                        reason = command.reason,
                    ),
                )
            }
        }

    private companion object {
        const val REASON = "Khách hủy yêu cầu"
    }
}
