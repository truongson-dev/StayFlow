package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.ReceiveGuestCashCommand
import com.diid.stayflow.inventory.application.port.inbound.ReceiveGuestCashUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryAudit
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuditEvent
import com.diid.stayflow.inventory.application.port.outbound.InventoryPayments
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork

/**
 * The order row lock serializes two receptionists; the payment is keyed per order, so a retry after a lost response
 * finds the order already received (`INVENTORY_ORDER_CASH_NOT_PENDING`) and records nothing twice.
 */
class ReceiveGuestCashService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val book: ServiceOrderBook,
    private val payments: InventoryPayments,
    private val views: ServiceOrderViews,
    private val audit: InventoryAudit,
) : ReceiveGuestCashUseCase {
    override fun execute(command: ReceiveGuestCashCommand) =
        inventoryOperation {
            work.execute {
                val scope = access.require(command.accommodationId, InventoryPermission.ORDER_UPDATE, write = true)
                val stored = book.lock(scope, command.orderId)
                val cash = stored.pendingCash()
                val bookingId = stored.bookingId
                val paymentId = payments.receiveCash(scope.id, bookingId, stored.id, stored.code, cash.amount, stored.reservationId)
                val received = stored.cashReceived(paymentId, scope.now)
                book.save(received, stored)
                audit.record(
                    InventoryAuditEvent(
                        scope.id,
                        "service.cash_received",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "service_order",
                        received.id,
                        scope.now,
                        before = stored.auditSnapshot(),
                        after = received.auditSnapshot(),
                        links = received.auditLinks(),
                        details =
                            mapOf("amount" to cash.amount, "collectedBy" to cash.collectedBy),
                        deduplicationKey = "service.cash_received:${received.id}",
                    ),
                )
                views.result(scope, received)
            }
        }
}
