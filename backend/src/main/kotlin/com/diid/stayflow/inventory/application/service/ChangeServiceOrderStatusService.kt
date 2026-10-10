package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.ChangeServiceOrderStatusCommand
import com.diid.stayflow.inventory.application.port.inbound.ChangeServiceOrderStatusUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryAudit
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuditEvent
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.domain.exception.invalidField
import com.diid.stayflow.inventory.domain.model.OrderStatus
import com.diid.stayflow.inventory.domain.model.parseEnum

class ChangeServiceOrderStatusService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val book: ServiceOrderBook,
    private val desk: ServiceOrderDesk,
    private val idempotency: ServiceOrderIdempotency,
    private val views: ServiceOrderViews,
    private val audit: InventoryAudit,
) : ChangeServiceOrderStatusUseCase {
    override fun execute(command: ChangeServiceOrderStatusCommand) =
        inventoryOperation {
            work.execute {
                val scope = access.require(command.accommodationId, InventoryPermission.ORDER_UPDATE, write = true)
                val target = parseEnum(OrderStatus.entries, command.status, "status")
                val method = paymentMethod(command.paymentMethod)
                if (method != null &&
                    target != OrderStatus.SERVED
                ) {
                    invalidField("paymentMethod", "A payment is taken when the order is served")
                }
                val stored = book.lock(scope, command.orderId)
                stored.requireDeskManaged()
                if (target == OrderStatus.SERVED && stored.walkIn) {
                    val retry =
                        ServiceOrderIdempotency.required(command.idempotencyKey, "serve", stored.id, command.paymentMethod)
                    idempotency.replayed(scope, retry)?.let { orderId ->
                        if (orderId != stored.id) ServiceOrderIdempotency.reused()
                        return@execute views.result(scope, stored)
                    }
                    // Zero-total orders have no cash receipt to replay; the locked terminal state is authoritative.
                    if (stored.status == OrderStatus.SERVED && stored.total == 0L) {
                        if (stored.settlementMethod(method) != stored.paymentMethod) ServiceOrderIdempotency.reused()
                        return@execute views.result(scope, stored)
                    }
                    val order = desk.serve(scope, stored.advance(target, scope.now), method, retry)
                    book.save(order, stored)
                    audit.record(
                        InventoryAuditEvent(
                            scope.id,
                            "service.order.status_changed",
                            scope.actor?.type ?: "SYSTEM",
                            scope.actor?.id,
                            "service_order",
                            order.id,
                            scope.now,
                            before = stored.auditSnapshot(),
                            after = order.auditSnapshot(),
                            links = order.auditLinks(),
                        ),
                    )
                    return@execute views.result(scope, order)
                }
                if (target == OrderStatus.SERVED && stored.status == OrderStatus.SERVED && !stored.walkIn) {
                    stored.settlementMethod(method) // Preserve rejection of payments on folio orders.
                    return@execute views.result(scope, stored)
                }
                val advanced = stored.advance(target, scope.now)
                val order = if (target == OrderStatus.SERVED) desk.serve(scope, advanced, method) else advanced
                book.save(order, stored)
                audit.record(
                    InventoryAuditEvent(
                        scope.id,
                        "service.order.status_changed",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "service_order",
                        order.id,
                        scope.now,
                        before = stored.auditSnapshot(),
                        after = order.auditSnapshot(),
                        links = order.auditLinks(),
                    ),
                )
                views.result(scope, order)
            }
        }
}
