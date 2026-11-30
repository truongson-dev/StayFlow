package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.GuestOrderTaskCommand
import com.diid.stayflow.inventory.application.port.inbound.DeliverGuestOrderUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryAudit
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuditEvent
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.domain.model.InventoryActorRef
import com.diid.stayflow.inventory.domain.port.outbound.ServiceOrderRepository

/**
 * The housekeeper who completed the delivery task authors the folio charge. For a cash order they answer whether the
 * guest paid them the total the guest saw (VAT included); that cash then waits for reception.
 */
class DeliverGuestOrderService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val orders: ServiceOrderRepository,
    private val book: ServiceOrderBook,
    private val desk: ServiceOrderDesk,
    private val audit: InventoryAudit,
) : DeliverGuestOrderUseCase {
    override fun execute(command: GuestOrderTaskCommand) =
        inventoryOperation {
            work.execute {
                val scope = access.system(command.accommodationId, InventoryActorRef(command.actorType, command.actorId))
                val stored = orders.findByTask(scope.id, command.taskId, lock = true) ?: return@execute
                val served = stored.delivered(scope.now, command.actorId, command.cashCollected, stored.guestTotal())
                desk.deliver(scope, served)
                book.save(served, stored)
                audit.record(
                    InventoryAuditEvent(
                        scope.id,
                        if (served.guest?.cash !=
                            null
                        ) {
                            "service.cash_collected"
                        } else {
                            "service.order.delivered"
                        },
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "service_order",
                        served.id,
                        scope.now,
                        before = stored.auditSnapshot(),
                        after = served.auditSnapshot(),
                        links = served.auditLinks(),
                        details =
                            mapOf("amount" to served.guest?.cash?.amount, "collectedBy" to served.guest?.cash?.collectedBy),
                    ),
                )
            }
        }
}
