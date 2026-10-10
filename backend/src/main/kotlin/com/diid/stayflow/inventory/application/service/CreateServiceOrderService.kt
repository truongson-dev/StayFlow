package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.CreateServiceOrderCommand
import com.diid.stayflow.inventory.application.port.inbound.CreateServiceOrderUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryAudit
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuditEvent
import com.diid.stayflow.inventory.application.port.outbound.InventoryCodeKind
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.port.outbound.InventoryVatRates
import com.diid.stayflow.inventory.domain.model.InventoryIdempotency
import com.diid.stayflow.inventory.domain.model.OrderStatus
import com.diid.stayflow.inventory.domain.model.OrderType
import com.diid.stayflow.inventory.domain.model.ServiceOrder
import com.diid.stayflow.inventory.domain.model.ServiceSaleEntry
import com.diid.stayflow.inventory.domain.model.parseEnum
import com.diid.stayflow.inventory.domain.port.outbound.ServiceOrderRepository
import com.diid.stayflow.inventory.domain.port.outbound.ServiceSaleJournal
import java.util.UUID

/**
 * `serveNow` replaces DiPMS `postToFolio`: the order is created SERVED with its stock, folio or cash effects. It moves
 * money or stock at once, so it needs an `Idempotency-Key`: the order id is derived from the key, and a retry returns
 * the order already created under it instead of charging the folio or taking stock twice.
 */
class CreateServiceOrderService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val orders: ServiceOrderRepository,
    private val journal: ServiceSaleJournal,
    private val desk: ServiceOrderDesk,
    private val codes: InventoryCodes,
    private val idempotency: ServiceOrderIdempotency,
    private val views: ServiceOrderViews,
    private val vat: InventoryVatRates,
    private val audit: InventoryAudit,
) : CreateServiceOrderUseCase {
    override fun execute(command: CreateServiceOrderCommand) =
        inventoryOperation {
            work.execute {
                val scope = access.require(command.accommodationId, InventoryPermission.ORDER_CREATE, write = true)
                val retry =
                    if (command.serveNow == true) {
                        ServiceOrderIdempotency.required(
                            command.idempotencyKey,
                            "create",
                            command.type,
                            command.customerName,
                            command.note,
                            command.paymentMethod,
                            command.items.joinToString(",") { "${it.itemId}:${it.qty}" },
                        )
                    } else {
                        null
                    }
                retry?.let { replay(scope, it, command) }?.let { return@execute views.result(scope, it) }
                val type = parseEnum(OrderType.entries, command.type, "type")
                val method = paymentMethod(command.paymentMethod)
                val stay = command.reservationId?.let { desk.reservation(scope, it, lock = true) }
                if (command.bookingId != null && stay != null && stay.booking?.id != command.bookingId) {
                    com.diid.stayflow.inventory.domain.exception
                        .invalidField("bookingId", "Booking does not own the reservation")
                }
                val booking =
                    command.bookingId?.let {
                        desk.orderBooking(scope, it, staged = command.serveNow != true, roomNamed = stay != null)
                    }
                val id = retry?.let { ServiceOrderIdempotency.orderId(scope.id, it.key) } ?: UUID.randomUUID().toString()
                val items = desk.price(scope, id, command.items)
                val code = codes.next(scope, InventoryCodeKind.SERVICE_ORDER, InventoryCodes.SERVICE_ORDER)
                val placed =
                    ServiceOrder
                        .place(
                            id,
                            scope.id,
                            code,
                            type,
                            booking,
                            command.customerName,
                            method,
                            command.note,
                            items,
                            scope.author(),
                            scope.now,
                            reservationId = command.reservationId,
                        ).copy(vatPercent = vat.snapshotPercent(scope.id))
                val order =
                    if (command.serveNow ==
                        true
                    ) {
                        desk.serve(scope, placed.advance(OrderStatus.SERVED, scope.now), null, retry)
                    } else {
                        placed
                    }
                orders.insert(order)
                journal.append(ServiceSaleEntry.changes(null, order))
                audit.record(
                    InventoryAuditEvent(
                        scope.id,
                        "service.order.created",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "service_order",
                        order.id,
                        scope.now,
                        before = emptyMap(),
                        after = order.auditSnapshot(),
                        links = order.auditLinks(),
                    ),
                )
                views.result(scope, order)
            }
        }

    /** The order already served under [retry]: found by its paid cash line (walk-in) or by the key-derived id. */
    private fun replay(
        scope: InventoryScope,
        retry: InventoryIdempotency,
        command: CreateServiceOrderCommand,
    ): ServiceOrder? {
        idempotency.replayed(scope, retry)?.let {
            val stored = orders.find(scope.id, it) ?: ServiceOrderIdempotency.reused()
            // Existing cash fingerprints predate booking identity; keep their format and validate the intent separately.
            if (stored.bookingId != command.bookingId || stored.reservationId != command.reservationId) ServiceOrderIdempotency.reused()
            return stored
        }
        val stored = orders.find(scope.id, ServiceOrderIdempotency.orderId(scope.id, retry.key)) ?: return null
        if (!ServiceOrderIdempotency.sameOrder(stored, command)) ServiceOrderIdempotency.reused()
        return stored
    }
}
