package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.OrderItemCommand
import com.diid.stayflow.inventory.application.port.outbound.InventoryBookings
import com.diid.stayflow.inventory.application.port.outbound.InventoryCashBook
import com.diid.stayflow.inventory.application.port.outbound.InventoryFolio
import com.diid.stayflow.inventory.application.port.outbound.InventoryGuestStay
import com.diid.stayflow.inventory.application.port.outbound.InventoryGuestStays
import com.diid.stayflow.inventory.domain.exception.conflict
import com.diid.stayflow.inventory.domain.exception.invalidField
import com.diid.stayflow.inventory.domain.exception.missing
import com.diid.stayflow.inventory.domain.model.BookingStatus
import com.diid.stayflow.inventory.domain.model.CatalogItem
import com.diid.stayflow.inventory.domain.model.InventoryBooking
import com.diid.stayflow.inventory.domain.model.InventoryIdempotency
import com.diid.stayflow.inventory.domain.model.InventoryLimits
import com.diid.stayflow.inventory.domain.model.InventoryStore
import com.diid.stayflow.inventory.domain.model.ItemType
import com.diid.stayflow.inventory.domain.model.MovementSource
import com.diid.stayflow.inventory.domain.model.OrderItem
import com.diid.stayflow.inventory.domain.model.OrderStatus
import com.diid.stayflow.inventory.domain.model.OrderStockAdjustment
import com.diid.stayflow.inventory.domain.model.OrderStockDisposition
import com.diid.stayflow.inventory.domain.model.PaymentMethod
import com.diid.stayflow.inventory.domain.model.ServiceOrder
import com.diid.stayflow.inventory.domain.port.outbound.CatalogItemRepository
import com.diid.stayflow.inventory.domain.port.outbound.OrderStockAdjustmentRepository
import com.diid.stayflow.inventory.domain.service.ServedOrderStock
import com.diid.stayflow.inventory.domain.service.StockBook
import java.util.UUID

/**
 * Money and stock effects of service orders, all inside the caller's transaction:
 * serving takes GOODS stock and charges the folio (booking) or records the payment (walk-in, D8);
 * editing a served booking order reconciles physical quantity deltas and reprices its folio line;
 * cancellation credits money independently of actual goods returned, consumed or wasted.
 * A guest order takes its stock when it is placed, so delivering it only charges the folio and cancelling it returns the stock.
 */
class ServiceOrderDesk(
    private val items: CatalogItemRepository,
    private val bookings: InventoryBookings,
    private val stock: StockKeeper,
    private val folio: InventoryFolio,
    private val cash: InventoryCashBook,
    private val adjustments: OrderStockAdjustmentRepository,
    private val stays: InventoryGuestStays,
) {
    /** Copies the current name and price of each active catalog item of the accommodation. */
    fun price(
        scope: InventoryScope,
        orderId: String,
        commands: List<OrderItemCommand>,
        catalog: Map<String, CatalogItem> = catalog(scope, commands),
    ): List<OrderItem> =
        commands.map { OrderItem.price(UUID.randomUUID().toString(), orderId, catalog.getValue(it.itemId), it.qty, scope.now) }

    /** The catalog items the order lines name, by id; an unknown one is not found. */
    fun catalog(
        scope: InventoryScope,
        commands: List<OrderItemCommand>,
    ): Map<String, CatalogItem> {
        if (commands.isEmpty()) invalidField("items", "An order needs at least one item")
        if (commands.size >
            InventoryLimits.ORDER_ITEMS
        ) {
            invalidField("items", "An order holds at most ${InventoryLimits.ORDER_ITEMS} items")
        }
        if (commands.any { it.itemId.isBlank() }) invalidField("items.itemId", "itemId is required")
        val found = items.findAll(scope.id, commands.map { it.itemId }.toSet()).associateBy { it.id }
        if (commands.any { it.itemId !in found }) missing("Catalog item not found")
        return found
    }

    fun booking(
        scope: InventoryScope,
        bookingId: String,
        lock: Boolean = false,
    ): InventoryBooking =
        (
            if (bookingId.isBlank()) {
                null
            } else if (lock) {
                bookings.lock(scope.id, bookingId)
            } else {
                bookings.find(scope.id, bookingId)
            }
        )
            ?: missing("Booking not found")

    /** Pre-arrival orders may be staged, but a closed account or terminal booking never accepts new work. */
    fun orderBooking(
        scope: InventoryScope,
        bookingId: String,
        staged: Boolean,
        roomNamed: Boolean,
    ): InventoryBooking {
        val booking = booking(scope, bookingId, lock = true)
        // Serving already locks the folio when posting, after stock. Only staged orders need this earlier lock:
        // taking it before stock for serveNow would invert the existing serve stock -> folio order.
        if (staged) folio.requireOpenForOrder(scope.id, bookingId)
        if (booking.status in setOf(BookingStatus.CHECKED_OUT, BookingStatus.CANCELLED, BookingStatus.NO_SHOW)) inHouse(booking)
        // Refused while placing: a staged order must not wait to find out when it is served.
        if (!roomNamed) folio.requireChargeRoom(scope.id, bookingId)
        return booking
    }

    fun reservation(
        scope: InventoryScope,
        id: String,
        lock: Boolean = false,
    ): InventoryGuestStay {
        val stay = (if (lock) stays.lock(scope.id, id) else stays.find(scope.id, id)) ?: missing("Reservation not found")
        stay.booking?.let(::inHouse)
        if (!stay.inHouse) conflict("Only an in-house reservation orders services", "INVENTORY_ORDER_RESERVATION_NOT_IN_HOUSE")
        return stay
    }

    /** [served] has just reached SERVED; returns it with the walk-in payment attached under [retry]. */
    fun serve(
        scope: InventoryScope,
        served: ServiceOrder,
        requested: PaymentMethod?,
        retry: InventoryIdempotency? = null,
    ): ServiceOrder {
        val method = served.settlementMethod(requested)
        val reservationId = served.reservationId
        if (reservationId != null) {
            reservation(scope, reservationId)
        } else {
            served.bookingId?.let { inHouse(booking(scope, it)) }
        }
        move(scope, served, served.quantities(), MovementSource.SERVICE_ORDER, sign = -1)
        val bookingId = served.bookingId
        if (!served.walkIn) {
            served.charges().forEach { folio.charge(scope.id, bookingId, served.id, it, scope.author(), served.reservationId) }
            return served
        }
        val collected = served.guestTotal()
        val entryId =
            if (method != null && collected > 0) {
                cash.receive(scope.id, served.id, method, collected, served.code, scope.author(), retry)
            } else {
                null
            }
        return served.paid(method, entryId)
    }

    /** Only a checked-in booking orders services and is charged for them. */
    fun inHouse(booking: InventoryBooking?): InventoryBooking {
        if (booking?.status != BookingStatus.CHECKED_IN) {
            conflict(
                "Only an in-house booking is charged for services",
                "INVENTORY_ORDER_BOOKING_NOT_IN_HOUSE",
                booking?.let { mapOf("status" to it.status.name) }.orEmpty(),
            )
        }
        return booking
    }

    /** A guest order holds its goods from placement; more than the stock left is `INVENTORY_ORDER_STOCK_SHORT` with the `stock` left. */
    fun reserve(
        scope: InventoryScope,
        placed: ServiceOrder,
    ) = stock.change(scope, InventoryStore.FRONT, placed.quantities().keys) { book ->
        apply(book, placed, placed.quantities(), MovementSource.SERVICE_ORDER, -1, STOCK_SHORT)
    }

    /** The task of a guest order completed: its stock already left, so only the folio of the in-house booking is charged. */
    fun deliver(
        scope: InventoryScope,
        served: ServiceOrder,
    ) {
        val id = served.reservationId ?: missing("Reservation not found")
        reservation(scope, id)
        served.charges().forEach { folio.charge(scope.id, served.bookingId, served.id, it, scope.author(), id) }
    }

    /** Served goods need explicit physical outcomes; a guest order not yet served returns only the stock it held. */
    fun cancel(
        scope: InventoryScope,
        stored: ServiceOrder,
        cancelled: ServiceOrder,
        disposition: OrderStockDisposition? = null,
    ) {
        if (stored.status != OrderStatus.SERVED && disposition != null) {
            invalidField("stockDisposition", "Only served goods need a physical disposition")
        }
        when {
            stored.status == OrderStatus.SERVED -> cancelServed(scope, cancelled, disposition)
            cancelled.guest != null -> move(scope, cancelled, cancelled.quantities(), MovementSource.SERVICE_ORDER_REVERSAL, sign = 1)
        }
    }

    /** Only additional units leave and explicitly returned units re-enter stock. Removed VAT parts drop to zero. */
    fun reviseServed(
        scope: InventoryScope,
        before: ServiceOrder,
        after: ServiceOrder,
        disposition: OrderStockDisposition?,
    ) {
        if (after.walkIn) return
        val bookingId = after.bookingId
        reconcile(scope, after, before.quantities(), after.quantities(), disposition)
        val charges = after.charges()
        val dropped = before.charges().filter { old -> charges.none { it.hasVat == old.hasVat } }.map { it.cleared() }
        (charges + dropped).forEach { folio.reprice(scope.id, bookingId, after.id, it, after.reservationId) }
    }

    /** Credit the order and record its physical outcomes without assuming that credited goods returned. */
    fun cancelServed(
        scope: InventoryScope,
        cancelled: ServiceOrder,
        disposition: OrderStockDisposition?,
    ) {
        reconcile(scope, cancelled, cancelled.quantities(), emptyMap(), disposition)
        val bookingId = cancelled.bookingId
        val reason = cancelled.cancelReason ?: cancelled.code
        when {
            !cancelled.walkIn -> {
                cancelled.charges().forEach {
                    folio.reprice(
                        scope.id,
                        bookingId,
                        cancelled.id,
                        it.cleared(),
                        cancelled.reservationId,
                    )
                }
            }

            cancelled.cashEntryId != null -> {
                cash.reverse(scope.id, cancelled.id, reason, scope.author())
            }
        }
    }

    private fun reconcile(
        scope: InventoryScope,
        order: ServiceOrder,
        before: Map<String, Int>,
        after: Map<String, Int>,
        disposition: OrderStockDisposition?,
    ) {
        val catalog = items.findAll(scope.id, (before.keys + after.keys).toSet())
        val goods = catalog.filter { it.type == ItemType.GOODS }.map { it.id }.toSet()
        if (catalog.size != (before.keys + after.keys).size) missing("Catalog item not found")
        val plan = ServedOrderStock.plan(before, after, goods, disposition)
        val changed = plan.issue.keys + plan.returnToStock.keys
        if (changed.isNotEmpty()) {
            stock.change(scope, InventoryStore.FRONT, changed) { book ->
                apply(book, order, plan.returnToStock, MovementSource.SERVICE_ORDER_REVERSAL, 1)
                apply(book, order, plan.issue, MovementSource.SERVICE_ORDER, -1)
            }
        }
        disposition?.let {
            adjustments.append(OrderStockAdjustment(scope.id, order.id, order.version, it, scope.author(), scope.now))
        }
    }

    private fun move(
        scope: InventoryScope,
        order: ServiceOrder,
        quantities: Map<String, Int>,
        source: MovementSource,
        sign: Int,
    ) = stock.change(scope, InventoryStore.FRONT, quantities.keys) { book -> apply(book, order, quantities, source, sign) }

    /** Orders sell FRONT items; SERVICE items carry no stock, GOODS move by `sign × qty` with unit cost 0. */
    private fun apply(
        book: StockBook,
        order: ServiceOrder,
        quantities: Map<String, Int>,
        source: MovementSource,
        sign: Int,
        negativeCode: String = StockBook.NEGATIVE,
    ) {
        for ((itemId, qty) in quantities.toSortedMap()) {
            if ((book.item(itemId) as? CatalogItem)?.type != ItemType.GOODS) continue
            book.apply(itemId, sign * qty, source, order.id, negativeCode, 0, order.code)
        }
    }

    companion object {
        const val STOCK_SHORT = "INVENTORY_ORDER_STOCK_SHORT"
    }
}
