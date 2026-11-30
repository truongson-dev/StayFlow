package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.PlaceGuestOrderCommand
import com.diid.stayflow.inventory.application.port.inbound.PlaceGuestOrderUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryAudit
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuditEvent
import com.diid.stayflow.inventory.application.port.outbound.InventoryCodeKind
import com.diid.stayflow.inventory.application.port.outbound.InventoryLocks
import com.diid.stayflow.inventory.application.port.outbound.InventoryProcessCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryTasks
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.port.outbound.InventoryVatRates
import com.diid.stayflow.inventory.domain.exception.conflict
import com.diid.stayflow.inventory.domain.exception.invalidField
import com.diid.stayflow.inventory.domain.model.GuestOrder
import com.diid.stayflow.inventory.domain.model.GuestSettlement
import com.diid.stayflow.inventory.domain.model.InventoryIdempotency
import com.diid.stayflow.inventory.domain.model.OrderType
import com.diid.stayflow.inventory.domain.model.ServiceOrder
import com.diid.stayflow.inventory.domain.model.parseEnum
import com.diid.stayflow.inventory.domain.port.outbound.ServiceOrderRepository
import java.util.Locale
import java.util.UUID

/**
 * A guest orders from the PWA for their own checked-in stay. The goods are held at once (more than the stock left is
 * `INVENTORY_ORDER_STOCK_SHORT` with the `stock` left), one `serving` task in the guest's analytic case delivers the
 * order, and the folio is charged when that task completes. The `Idempotency-Key` derives the order id per stay, so a
 * retry returns the order already placed and a key reused for another request is `INVENTORY_IDEMPOTENCY_CONFLICT`.
 */
class PlaceGuestOrderService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val orders: ServiceOrderRepository,
    private val desk: ServiceOrderDesk,
    private val codes: InventoryCodes,
    private val tasks: InventoryTasks,
    private val locks: InventoryLocks,
    private val vat: InventoryVatRates,
    private val audit: InventoryAudit,
) : PlaceGuestOrderUseCase {
    override fun execute(command: PlaceGuestOrderCommand) =
        inventoryOperation {
            work.execute {
                val guest = access.guest(command.accommodationId, write = true, ordering = true)
                val scope = guest.scope
                if (command.expectedTotal != null &&
                    command.expectedTotal < 0
                ) {
                    invalidField("expectedTotal", "expectedTotal must be 0 or more")
                }
                val id = orderId(scope.id, guest.reservationId, key(command.idempotencyKey))
                locks.acquire(scope.id, "inventory:guest-order:$id")
                orders.find(scope.id, id)?.let { stored ->
                    if (!sameOrder(stored, command)) ServiceOrderIdempotency.reused()
                    return@execute stored.guestResult()
                }
                val snapshot = vat.snapshotPercent(scope.id)
                val settlement = parseEnum(GuestSettlement.entries, command.settlement ?: "", "settlement")
                val stay = desk.reservation(scope, guest.reservationId, lock = true)
                val booking = stay.booking
                val catalog = desk.catalog(scope, command.items)
                val draft =
                    ServiceOrder
                        .place(
                            id,
                            scope.id,
                            codes.next(scope, InventoryCodeKind.SERVICE_ORDER, InventoryCodes.SERVICE_ORDER),
                            OrderType.of(catalog.values.map { it.details.group }),
                            booking,
                            null,
                            null,
                            command.note,
                            desk.price(scope, id, command.items, catalog),
                            scope.author(),
                            scope.now,
                            reservationId = guest.reservationId,
                        ).copy(vatPercent = snapshot)
                val total = draft.guestTotal()
                if (command.expectedTotal != null && command.expectedTotal != total) {
                    conflict(
                        "The order price changed; preview it again",
                        "INVENTORY_ORDER_PRICE_CHANGED",
                        mapOf("total" to total, "expectedTotal" to command.expectedTotal),
                    )
                }
                val taskId =
                    tasks.request(
                        scope.id,
                        request(draft, settlement, total),
                        InventoryProcessCase(command.caseId),
                    )
                val order = draft.copy(guest = GuestOrder(guest.reservationId, taskId, settlement))
                desk.reserve(scope, order)
                orders.insert(order)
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
                order.guestResult()
            }
        }

    private fun key(value: String?): String {
        val header = InventoryIdempotency.HEADER
        if (value.isNullOrBlank() || value.length > InventoryIdempotency.MAX_KEY) {
            invalidField(header, "$header must be 1-${InventoryIdempotency.MAX_KEY} characters")
        }
        return value
    }

    /** What the housekeeper reads on the task: the order, what to collect and the guest's note. */
    private fun request(
        order: ServiceOrder,
        settlement: GuestSettlement,
        total: Long,
    ): String {
        val items = "Đơn ${order.code}: ${order.items.joinToString(", ") { "${it.itemName} x${it.qty}" }}"
        val payment =
            when (settlement) {
                GuestSettlement.CASH -> "Thu tiền mặt: ${dong(total)}"
                GuestSettlement.ROOM -> "Ghi vào phòng"
            }
        return listOfNotNull(items.take(ITEMS_TEXT), payment, order.note?.let { "Ghi chú: $it" }).joinToString("\n")
    }

    private companion object {
        const val ITEMS_TEXT = 2000
        val VIETNAMESE: Locale = Locale.forLanguageTag("vi-VN")

        /**
         * Đồng as the clients' `formatMoney` writes them (`32.400 ₫`, no-break space): the only amount the backend
         * writes into a stored text, since a task's content is free text and not a money field.
         */
        fun dong(amount: Long): String = "${String.format(VIETNAMESE, "%,d", amount)}\u00A0₫"

        /** Stable per stay and key, so a retry finds the order it placed and another guest's key never collides. */
        fun orderId(
            accommodationId: String,
            reservationId: String,
            key: String,
        ): String =
            UUID.nameUUIDFromBytes("inventory:guest-order:$accommodationId:$reservationId:$key".toByteArray(Charsets.UTF_8)).toString()

        fun sameOrder(
            stored: ServiceOrder,
            command: PlaceGuestOrderCommand,
        ) = stored.guest?.settlement?.name == command.settlement &&
            stored.note == command.note?.trim()?.ifEmpty { null } &&
            (command.expectedTotal == null || command.expectedTotal == stored.guestTotal()) &&
            lines(stored.items.map { it.itemId to it.qty }) == lines(command.items.map { it.itemId to it.qty })

        /** Stored lines come back in insertion-id order, so a retry matches the same lines in any order. */
        private fun lines(items: List<Pair<String, Int>>) = items.sortedWith(compareBy({ it.first }, { it.second }))
    }
}
