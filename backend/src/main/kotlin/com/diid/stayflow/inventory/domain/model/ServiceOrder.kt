package com.diid.stayflow.inventory.domain.model

import com.diid.stayflow.inventory.domain.exception.conflict
import com.diid.stayflow.inventory.domain.exception.invalid
import com.diid.stayflow.inventory.domain.exception.invalidField
import java.math.BigInteger
import java.time.Instant

enum class OrderType {
    FNB,
    SPA,
    LAUNDRY,
    TRANSPORT,
    OTHER,
    ;

    companion object {
        /** The type of a guest order follows its items: food and minibar are FNB, one service group is that service, a mix is OTHER. */
        fun of(groups: Collection<ItemGroup>): OrderType {
            val types =
                groups
                    .map {
                        when (it) {
                            ItemGroup.FNB, ItemGroup.MINIBAR -> FNB
                            ItemGroup.SPA -> SPA
                            ItemGroup.LAUNDRY -> LAUNDRY
                            ItemGroup.TRANSPORT -> TRANSPORT
                            ItemGroup.OTHER -> OTHER
                        }
                    }.toSet()
            return types.singleOrNull() ?: OTHER
        }
    }
}

enum class OrderStatus {
    NEW,
    PREPARING,
    SERVED,
    CANCELLED,
}

/** How a guest pays an order they placed: cash to the housekeeper who delivers it, or onto the room folio. */
enum class GuestSettlement {
    CASH,
    ROOM,
}

/**
 * The cash a housekeeper ([collectedBy]) took from the guest on delivery, VAT included ([amount]). It is pending until
 * reception receives it from them, which records the folio payment [paymentId].
 */
data class GuestCash(
    val collectedBy: String,
    val amount: Long,
    val collectedAt: Instant,
    val paymentId: String? = null,
    val receivedAt: Instant? = null,
) {
    init {
        if (collectedBy.isBlank() || amount < 1 || paymentId?.isBlank() == true || (paymentId == null) != (receivedAt == null)) {
            invalid("Invalid guest cash")
        }
    }

    val pending: Boolean get() = paymentId == null
}

/**
 * A guest's own order from the PWA: the stay ([reservationId]) that placed it and the task ([taskId]) that delivers it.
 * Only a cash order carries the [cash] its housekeeper collected.
 */
data class GuestOrder(
    val reservationId: String,
    val taskId: String,
    val settlement: GuestSettlement,
    val cash: GuestCash? = null,
) {
    init {
        if (reservationId.isBlank() || taskId.isBlank()) invalid("Invalid guest order")
        if (cash != null && settlement != GuestSettlement.CASH) invalid("Only a cash order collects cash")
    }
}

/** What a guest pays for a pre-VAT [amount]: billing adds the accommodation's VAT percent, rounded half-up, to a line with VAT. */
object GuestPrice {
    fun of(
        amount: Long,
        hasVat: Boolean,
        vatPercent: Int,
    ): Long {
        if (!hasVat || vatPercent <= 0 || amount == 0L) return amount
        return exactAmount("items.qty") {
            Math.addExact(amount, Math.addExact(Math.multiplyExact(amount, vatPercent.toLong()), 50L) / 100)
        }
    }
}

/** A requested order item before pricing. */
data class OrderItemInput(
    val itemId: String,
    val qty: Int,
)

/** Name, pre-VAT price and VAT flag are copied from the catalog when the item is ordered: `lineTotal = qty × unitPrice`. */
data class OrderItem(
    val id: String,
    val accommodationId: String,
    val orderId: String,
    val itemId: String,
    val itemName: String,
    val qty: Int,
    val unitPrice: Long,
    val lineTotal: Long,
    val hasVat: Boolean,
    val createdAt: Instant,
) {
    init {
        if (id.isBlank() || accommodationId.isBlank() || orderId.isBlank() || itemId.isBlank() || itemName.isBlank()) {
            invalid("Invalid order item")
        }
        if (qty < 1) invalidField("items.qty", "qty must be at least 1")
        if (unitPrice < 0) invalid("Invalid unit price")
        if (lineTotal != exactAmount("items.qty") { Math.multiplyExact(qty.toLong(), unitPrice) }) invalid("Invalid line total")
    }

    companion object {
        /** Only an active item of the accommodation can be ordered; its current name, price and VAT flag are kept. */
        fun price(
            id: String,
            orderId: String,
            item: CatalogItem,
            qty: Int,
            now: Instant,
        ): OrderItem {
            if (!item.active) invalidField("items.itemId", "Item ${item.code} is inactive")
            if (qty < 1) invalidField("items.qty", "qty must be at least 1")
            val lineTotal = exactAmount("items.qty") { Math.multiplyExact(qty.toLong(), item.details.price) }
            return OrderItem(
                id,
                item.accommodationId,
                orderId,
                item.id,
                item.details.name,
                qty,
                item.details.price,
                lineTotal,
                item.details.hasVat,
                now,
            )
        }
    }
}

/**
 * One folio line of a booking order: its items with VAT ([hasVat]) or its items without, at their pre-VAT [amount].
 * A part of one item at one price posts its real [quantity] and unit price, so the folio and the invoice read "SL 2";
 * a part of several items is one line of quantity 1 that lists them.
 */
data class ServiceCharge(
    val hasVat: Boolean,
    val description: String,
    val amount: Long,
    val quantity: Int = 1,
    val vatPercent: Int? = null,
) {
    init {
        if (quantity < 1 || amount % quantity != 0L) invalid("Invalid service charge quantity")
    }

    val unitAmount: Long get() = amount / quantity

    /** The line of a part the order no longer holds, or of a cancelled order: 0, one unit. */
    fun cleared() = copy(amount = 0, quantity = 1)
}

/**
 * A service order: `NEW → PREPARING → SERVED`, `NEW → SERVED`, or `CANCELLED` from any of those.
 * With a booking the served total goes to the folio; a walk-in order (no booking, [customerName]) is paid on the spot (D8).
 * A [guest] order follows its delivery task instead of the desk: it holds its stock from placement, is served when the
 * task completes, and the desk may only cancel it.
 */
data class ServiceOrder(
    val id: String,
    val accommodationId: String,
    val code: String,
    val type: OrderType,
    val bookingId: String?,
    val customerName: String?,
    val status: OrderStatus,
    val total: Long,
    val paymentMethod: PaymentMethod?,
    val cashEntryId: String?,
    val note: String?,
    val servedAt: Instant?,
    val cancelledAt: Instant?,
    val cancelReason: String?,
    val version: Long,
    val items: List<OrderItem>,
    val createdBy: InventoryActorRef,
    val createdAt: Instant,
    val updatedAt: Instant,
    val guest: GuestOrder? = null,
    val vatPercent: Int? = null,
    private val chargedReservationId: String? = null,
) {
    init {
        if (id.isBlank() || accommodationId.isBlank() || code.isBlank()) invalid("Invalid service order")
        if (guest != null && chargedReservationId != null &&
            guest.reservationId != chargedReservationId
        ) {
            invalid("A guest order belongs to its stay")
        }
        if (reservationId?.isBlank() == true) invalid("Invalid reservation")
        if (bookingId == null && reservationId == null &&
            customerName == null
        ) {
            invalidField("customerName", "A walk-in order needs a customer name")
        }
        if ((bookingId != null || reservationId != null) && (paymentMethod != null || cashEntryId != null)) {
            invalidField("paymentMethod", "A booking order is charged to the folio")
        }
        if (items.isEmpty()) invalidField("items", "An order needs at least one item")
        if (items.size > InventoryLimits.ORDER_ITEMS) invalidField("items", "An order holds at most ${InventoryLimits.ORDER_ITEMS} items")
        if (total != sum(items)) invalid("Order total must equal the sum of its items")
        if (vatPercent != null && vatPercent !in 0..100) invalid("Invalid order VAT snapshot")
        quantities()
    }

    val reservationId: String? get() = guest?.reservationId ?: chargedReservationId

    val walkIn: Boolean get() = bookingId == null && reservationId == null

    /** Status and items of a guest order follow its delivery task; the desk only cancels it. */
    fun requireDeskManaged() {
        if (guest != null) {
            conflict("A guest order follows its delivery task; cancel it instead", "INVENTORY_ORDER_GUEST_MANAGED", params(status))
        }
    }

    /**
     * The housekeeper [staffId] completed the delivery task of this guest order. A cash order above 0 needs their answer
     * ([cashCollected]) for its [guestTotal], else `INVENTORY_ORDER_CASH_ANSWER_REQUIRED` with that `total`: the cash they
     * took waits for reception, and a guest who did not pay settles it on the folio at checkout.
     */
    fun delivered(
        now: Instant,
        staffId: String,
        cashCollected: Boolean?,
        guestTotal: Long,
    ): ServiceOrder {
        val guest = guest ?: invalid("Only a guest order is delivered by its task")
        val served = advance(OrderStatus.SERVED, now)
        if (guest.settlement != GuestSettlement.CASH || guestTotal == 0L) return served
        val collected =
            cashCollected
                ?: conflict("Say whether the guest paid the cash", CASH_ANSWER_REQUIRED, mapOf("total" to guestTotal))
        return served.copy(guest = guest.copy(cash = if (collected) GuestCash(staffId, guestTotal, served.updatedAt) else null))
    }

    /** The cash its housekeeper still holds for reception, else `INVENTORY_ORDER_CASH_NOT_PENDING`. */
    fun pendingCash(): GuestCash =
        guest?.cash?.takeIf { it.pending && status == OrderStatus.SERVED }
            ?: conflict("No cash of this order waits for reception", "INVENTORY_ORDER_CASH_NOT_PENDING")

    /** Reception received the cash its housekeeper still holds; the folio [paymentId] records it. */
    fun cashReceived(
        paymentId: String,
        now: Instant,
    ): ServiceOrder {
        val cash = pendingCash()
        val at = maxOf(now, updatedAt)
        return copy(
            guest = guest?.copy(cash = cash.copy(paymentId = paymentId, receivedAt = at)),
            version = version + 1,
            updatedAt = at,
        )
    }

    fun requireVersion(expected: Long) {
        if (expected != version) conflict("The order changed; reload it", "INVENTORY_STALE_VERSION", mapOf("version" to version))
    }

    /** Status moves forward only; cancelling has its own call with a reason. */
    fun advance(
        target: OrderStatus,
        now: Instant,
    ): ServiceOrder {
        if (target == OrderStatus.CANCELLED) invalidField("status", "Cancel an order with its reason")
        val allowed =
            when (status) {
                OrderStatus.NEW -> target == OrderStatus.PREPARING || target == OrderStatus.SERVED
                OrderStatus.PREPARING -> target == OrderStatus.SERVED
                else -> false
            }
        if (!allowed) transitionRefused(target)
        val at = maxOf(now, updatedAt)
        return copy(status = target, servedAt = if (target == OrderStatus.SERVED) at else servedAt, version = version + 1, updatedAt = at)
    }

    /**
     * The method a served walk-in order is paid with: the one sent now, else the one stored at creation. A booking
     * order takes none. A walk-in order above 0 without one is `INVENTORY_ORDER_PAYMENT_REQUIRED`.
     */
    fun settlementMethod(requested: PaymentMethod?): PaymentMethod? {
        if (!walkIn) {
            if (requested != null) invalidField("paymentMethod", "A booking order is charged to the folio")
            return null
        }
        val method = requested ?: paymentMethod
        if (method == null && total > 0) conflict("A walk-in order is paid when it is served", "INVENTORY_ORDER_PAYMENT_REQUIRED")
        return method
    }

    fun paid(
        method: PaymentMethod?,
        cashEntryId: String?,
    ) = copy(paymentMethod = method, cashEntryId = cashEntryId)

    /** Existing lines retain the price/name/tax accepted with this order; only newly added items use today's catalog. */
    fun priceRevision(
        requested: List<OrderItemInput>,
        catalog: Map<String, CatalogItem>,
        now: Instant,
        newId: () -> String,
    ): List<OrderItem> {
        val previous = items.groupBy { it.itemId }
        val amounts = requested.groupBy { it.itemId }.mapValues { (_, lines) -> lines.sumOf { it.qty.toLong() } }
        return requested.map { input ->
            val current = catalog[input.itemId] ?: invalidField("items.itemId", "Unknown catalog item")
            val old = previous[input.itemId]
            if (old == null) {
                OrderItem.price(newId(), id, current, input.qty, now)
            } else {
                if (input.qty < 1) invalidField("items.qty", "qty must be at least 1")
                if (!current.active && amounts.getValue(input.itemId) > old.sumOf { it.qty.toLong() }) {
                    invalidField("items.itemId", "An inactive item cannot increase its ordered quantity")
                }
                if (old.distinctBy { it.unitPrice to it.hasVat }.size != 1) {
                    invalidField("items", "An item with different accepted prices cannot be merged into a single quantity")
                }
                val accepted = old.first()
                accepted.copy(
                    id = newId(),
                    qty = input.qty,
                    lineTotal = exactAmount("items.qty") { Math.multiplyExact(input.qty.toLong(), accepted.unitPrice) },
                )
            }
        }
    }

    /** New and preparing orders change freely; a served one only when it is charged to a booking folio. */
    fun revise(
        note: String?,
        items: List<OrderItem>?,
        now: Instant,
    ): ServiceOrder {
        when (status) {
            OrderStatus.NEW, OrderStatus.PREPARING -> Unit
            OrderStatus.SERVED -> if (walkIn) conflict("A served walk-in order is cancelled, not edited", TRANSITION, params(status))
            OrderStatus.CANCELLED -> conflict("A cancelled order does not change", TRANSITION, params(status))
        }
        val lines = items ?: this.items
        return copy(
            note = optionalText(note, "note", InventoryTextLimits.NOTE),
            items = lines,
            total = sum(lines),
            version = version + 1,
            updatedAt = maxOf(now, updatedAt),
        )
    }

    fun cancel(
        reason: String?,
        now: Instant,
    ): ServiceOrder {
        val text = requiredText(reason, "reason", InventoryTextLimits.REASON)
        if (status == OrderStatus.CANCELLED) transitionRefused(OrderStatus.CANCELLED)
        if (guest?.cash?.pending == true) {
            conflict(
                "Receive the cash the housekeeper holds before cancelling",
                "INVENTORY_ORDER_CASH_PENDING",
                mapOf("amount" to guest.cash.amount),
            )
        }
        val at = maxOf(now, updatedAt)
        return copy(status = OrderStatus.CANCELLED, cancelledAt = at, cancelReason = text, version = version + 1, updatedAt = at)
    }

    /** Goods quantity per item, used to take and return stock; a sum beyond the stock range is refused, never wrapped. */
    fun quantities(): Map<String, Int> =
        items.groupBy { it.itemId }.mapValues { (_, lines) ->
            lines.fold(0) { sum, line -> exactAmount("items.qty") { Math.addExact(sum, line.qty).toLong() }.toInt() }
        }

    /** What the guest pays: the folio lines of the order with their VAT. */
    fun guestTotal(): Long =
        exactAmount("items.qty") {
            charges().fold(0L) { sum, it -> Math.addExact(sum, GuestPrice.of(it.amount, it.hasVat, vatPercent ?: 0)) }
        }

    /** The VAT inside [guestTotal] by item: the VAT part's tax shared by line total, adding up to it exactly. */
    fun vatByItem(): Map<String, Long> {
        val taxed = items.filter { it.hasVat }
        val base = sum(taxed)
        val vat = exactAmount("items.qty") { Math.subtractExact(GuestPrice.of(base, true, vatPercent ?: 0), base) }
        if (vat == 0L) return emptyMap()
        var sold = 0L
        var shared = 0L
        return taxed.groupBy { it.itemId }.mapValues { (_, lines) ->
            sold = exactAmount("items.qty") { Math.addExact(sold, sum(lines)) }
            val upTo =
                BigInteger
                    .valueOf(vat)
                    .multiply(BigInteger.valueOf(sold))
                    .divide(BigInteger.valueOf(base))
                    .toLong()
            Math.subtractExact(upTo, shared).also { shared = upTo }
        }
    }

    /** The folio lines of a booking order: one per VAT part that holds items, the items with VAT first. */
    fun charges(): List<ServiceCharge> =
        listOf(true, false).mapNotNull { hasVat ->
            items
                .filter { it.hasVat == hasVat }
                .takeIf { it.isNotEmpty() }
                ?.let { part ->
                    ServiceCharge(
                        hasVat,
                        describe(part),
                        sum(part),
                        quantity(part),
                        if (hasVat) vatPercent else null,
                    )
                }
        }

    private fun describe(part: List<OrderItem>) = "$code ${part.joinToString(", ") { "${it.itemName} x${it.qty}" }}".take(DESCRIPTION)

    private fun transitionRefused(target: OrderStatus): Nothing =
        conflict("An order cannot move from $status to $target", TRANSITION, mapOf("from" to status.name, "to" to target.name))

    companion object {
        const val TRANSITION = "INVENTORY_ORDER_INVALID_TRANSITION"
        const val CASH_ANSWER_REQUIRED = "INVENTORY_ORDER_CASH_ANSWER_REQUIRED"
        private const val DESCRIPTION = 300

        private fun params(status: OrderStatus) = mapOf("from" to status.name)

        /** The units of a part that is one item at one price; 1 for a part listing several items. */
        private fun quantity(items: List<OrderItem>) =
            if (items.distinctBy { it.itemId to it.unitPrice }.size == 1) {
                items.fold(0) { sum, line -> exactAmount("items.qty") { Math.addExact(sum, line.qty).toLong() }.toInt() }
            } else {
                1
            }

        private fun sum(items: List<OrderItem>) =
            exactAmount("items.qty") { items.fold(0L) { total, item -> Math.addExact(total, item.lineTotal) } }

        fun place(
            id: String,
            accommodationId: String,
            code: String,
            type: OrderType,
            booking: InventoryBooking?,
            customerName: String?,
            paymentMethod: PaymentMethod?,
            note: String?,
            items: List<OrderItem>,
            actor: InventoryActorRef,
            now: Instant,
            guest: GuestOrder? = null,
            reservationId: String? = guest?.reservationId,
        ): ServiceOrder {
            if ((booking != null || reservationId != null) &&
                paymentMethod != null
            ) {
                invalidField("paymentMethod", "A booking order is charged to the folio")
            }
            return ServiceOrder(
                id,
                accommodationId,
                code,
                type,
                booking?.id,
                optionalText(customerName, "customerName", InventoryTextLimits.NAME),
                OrderStatus.NEW,
                sum(items),
                paymentMethod,
                null,
                optionalText(note, "note", InventoryTextLimits.NOTE),
                null,
                null,
                null,
                0,
                items,
                actor,
                now,
                now,
                guest,
                chargedReservationId = reservationId,
            )
        }
    }
}
