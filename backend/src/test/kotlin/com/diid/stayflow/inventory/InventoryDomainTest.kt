package com.diid.stayflow.inventory

import com.diid.stayflow.inventory.domain.exception.InventoryFailure
import com.diid.stayflow.inventory.domain.exception.InventoryFailureKind
import com.diid.stayflow.inventory.domain.model.BookingStatus
import com.diid.stayflow.inventory.domain.model.CatalogItem
import com.diid.stayflow.inventory.domain.model.DocumentHeader
import com.diid.stayflow.inventory.domain.model.DocumentLineInput
import com.diid.stayflow.inventory.domain.model.DocumentPayment
import com.diid.stayflow.inventory.domain.model.DocumentStatus
import com.diid.stayflow.inventory.domain.model.DocumentType
import com.diid.stayflow.inventory.domain.model.GuestCash
import com.diid.stayflow.inventory.domain.model.GuestOrder
import com.diid.stayflow.inventory.domain.model.GuestPrice
import com.diid.stayflow.inventory.domain.model.GuestSettlement
import com.diid.stayflow.inventory.domain.model.InternalItem
import com.diid.stayflow.inventory.domain.model.InternalItemDetails
import com.diid.stayflow.inventory.domain.model.InternalItemGroup
import com.diid.stayflow.inventory.domain.model.InventoryActorRef
import com.diid.stayflow.inventory.domain.model.InventoryBooking
import com.diid.stayflow.inventory.domain.model.InventoryDocument
import com.diid.stayflow.inventory.domain.model.InventoryStore
import com.diid.stayflow.inventory.domain.model.ItemDetails
import com.diid.stayflow.inventory.domain.model.ItemGroup
import com.diid.stayflow.inventory.domain.model.ItemType
import com.diid.stayflow.inventory.domain.model.MovementSource
import com.diid.stayflow.inventory.domain.model.OrderItem
import com.diid.stayflow.inventory.domain.model.OrderItemInput
import com.diid.stayflow.inventory.domain.model.OrderStatus
import com.diid.stayflow.inventory.domain.model.OrderType
import com.diid.stayflow.inventory.domain.model.PaymentMethod
import com.diid.stayflow.inventory.domain.model.PaymentMode
import com.diid.stayflow.inventory.domain.model.ServiceCharge
import com.diid.stayflow.inventory.domain.model.ServiceOrder
import com.diid.stayflow.inventory.domain.model.StockMovement
import com.diid.stayflow.inventory.domain.model.StockedItem
import com.diid.stayflow.inventory.domain.service.StockBook
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.function.Executable
import java.time.Instant
import java.time.LocalDate

class InventoryDomainTest {
    private val now = Instant.parse("2026-09-25T03:00:00Z")
    private val actor = InventoryActorRef("STAFF", "keeper")
    private val cola = goods("cola", stock = 5)
    private val beer = goods("beer", stock = 0)
    private val spa =
        CatalogItem.create("spa", "hotel-a", "MH26-0003", ItemType.SERVICE, details("Spa", 300_000, ItemType.SERVICE, null), now)

    private fun details(
        name: String,
        price: Long,
        type: ItemType = ItemType.GOODS,
        unit: String? = "chai",
    ) = ItemDetails.of(type, name, ItemGroup.FNB, unit, price, false, 2)

    private fun goods(
        id: String,
        stock: Int,
    ) = CatalogItem.create(id, "hotel-a", "MH26-$id", ItemType.GOODS, details(id, 20_000), now).copy(stock = stock)

    private fun fails(
        code: String,
        kind: InventoryFailureKind = InventoryFailureKind.CONFLICT,
        block: () -> Unit,
    ): InventoryFailure {
        val failure = assertThrows(InventoryFailure::class.java, Executable(block))
        assertEquals(code, failure.code)
        assertEquals(kind, failure.kind)
        return failure
    }

    private fun book(vararg items: StockedItem): StockBook {
        var next = 0
        return StockBook(items.toList(), { "m-${++next}" }, now)
    }

    private fun document(
        type: DocumentType,
        vararg lines: Pair<String, Int>,
        cost: Long = 10_000,
        supplierId: String? = null,
        payment: DocumentPayment? = null,
    ) = InventoryDocument.draft(
        "doc-1",
        "hotel-a",
        "${type.codePrefix}26-0001",
        type,
        InventoryStore.FRONT,
        DocumentHeader.of(supplierId, LocalDate.parse("2026-09-25"), payment, null),
        lines.mapIndexed {
            index,
            (item, qty),
            ->
            InventoryDocument.line("l-$index", "hotel-a", "doc-1", DocumentLineInput(item, qty, cost), now)
        },
        actor,
        now,
    )

    private fun order(
        booking: InventoryBooking? = null,
        method: PaymentMethod? = null,
        vararg items: Pair<CatalogItem, Int> = arrayOf(cola to 2),
    ) = ServiceOrder.place(
        "order-1",
        "hotel-a",
        "SO26-0001",
        OrderType.FNB,
        booking,
        if (booking == null) "Walk-in guest" else null,
        method,
        null,
        items.mapIndexed { index, (item, qty) -> OrderItem.price("i-$index", "order-1", item, qty, now) },
        actor,
        now,
    )

    @Test fun `stock moves through the ledger and never below zero`() {
        val stock = book(cola, beer)
        val first = stock.apply("cola", -3, MovementSource.SERVICE_ORDER, "order-1", StockBook.NEGATIVE)
        assertEquals(5, first.stockBefore)
        assertEquals(2, first.stockAfter)
        // A second change of the same item sees the running balance, not the stock read at lock time.
        val short = fails(StockBook.NEGATIVE) { stock.apply("cola", -3, MovementSource.SERVICE_ORDER, "order-2", StockBook.NEGATIVE) }
        assertEquals(mapOf("itemId" to "cola", "stock" to 2, "qtyDelta" to -3), short.params)
        fails(StockBook.NEGATIVE_ON_VOID) { stock.apply("beer", -1, MovementSource.DOCUMENT_VOID, "doc-1", StockBook.NEGATIVE_ON_VOID) }
        stock.apply("beer", 4, MovementSource.DOCUMENT, "doc-1", StockBook.NEGATIVE, 9_000)
        assertEquals(listOf("cola", "beer"), stock.changedItems.map { it.id })
        assertEquals(listOf(2, 4), stock.changedItems.map { it.stock })
        assertEquals(2, stock.movements.size)
        fails("INVENTORY_ITEM_NOT_GOODS") { book(spa).apply("spa", 1, MovementSource.DOCUMENT, "doc-1", StockBook.NEGATIVE) }
        // The ledger row itself carries the delta check of the table.
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) {
            StockMovement("m", "hotel-a", InventoryStore.FRONT, "cola", MovementSource.DOCUMENT, "doc", 1, 5, 7, 0, null, now)
        }
        assertTrue(cola.copy(stock = 2).low)
        assertTrue(!spa.low)
    }

    @Test fun `internal items keep their own stock and ledger store`() {
        val towel =
            InternalItem.create(
                "towel",
                "hotel-a",
                "VT26-0001",
                InternalItemDetails.of("Khăn tắm", InternalItemGroup.LINEN, "cái", 3),
                now,
            )
        assertTrue(towel.low)
        val stock = book(towel)
        val received = stock.apply("towel", 10, MovementSource.DOCUMENT, "doc-1", StockBook.NEGATIVE, 40_000)
        assertEquals(InventoryStore.INTERNAL, received.store)
        assertEquals(10, received.stockAfter)
        assertTrue(!(stock.changedItems.single() as InternalItem).low)
        fails(StockBook.NEGATIVE) { stock.apply("towel", -11, MovementSource.DOCUMENT, "doc-2", StockBook.NEGATIVE) }
        assertEquals(InventoryStore.FRONT, book(cola).apply("cola", -1, MovementSource.SERVICE_ORDER, "order-1", StockBook.NEGATIVE).store)
        // Internal consumables are counted, so their unit is required rather than defaulted.
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) {
            InternalItemDetails.of("Khăn tắm", InternalItemGroup.LINEN, null, 0)
        }
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) {
            InternalItemDetails.of("Khăn tắm", InternalItemGroup.LINEN, "cái", -1)
        }
    }

    @Test fun `goods state their unit while a service falls back to the default`() {
        for (blank in listOf(null, "", "   ")) {
            fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) {
                ItemDetails.of(ItemType.GOODS, "Cola", ItemGroup.FNB, blank, 20_000, true, 0)
            }
            assertEquals(
                ItemDetails.DEFAULT_UNIT,
                ItemDetails.of(ItemType.SERVICE, "Spa", ItemGroup.SPA, blank, 300_000, true, 0).unit,
            )
        }
        assertEquals("chai", ItemDetails.of(ItemType.GOODS, "Cola", ItemGroup.FNB, " chai ", 20_000, true, 0).unit)
        assertEquals("Chuyến", ItemDetails.of(ItemType.SERVICE, "Xe", ItemGroup.TRANSPORT, "Chuyến", 250_000, true, 0).unit)
        // A goods item that already stores the default word keeps it when the same unit is sent again.
        assertEquals(
            ItemDetails.DEFAULT_UNIT,
            ItemDetails.of(ItemType.GOODS, "Cola", ItemGroup.FNB, ItemDetails.DEFAULT_UNIT, 20_000, true, 0).unit,
        )
    }

    @Test fun `document lines follow their type and total the moved value`() {
        val adjust = document(DocumentType.ADJUST, "cola" to -2, "beer" to 3, cost = 5_000)
        assertEquals(listOf(10_000L, 15_000L), adjust.lines.map { it.lineTotal })
        assertEquals(25_000, adjust.total)
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) { document(DocumentType.IN, "cola" to 0) }
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) { document(DocumentType.OUT, "cola" to -1) }
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) { document(DocumentType.ADJUST, "cola" to 0) }
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) { document(DocumentType.STOCKTAKE, "cola" to 1, "cola" to 2) }
        val counted = document(DocumentType.STOCKTAKE, "cola" to 0)
        assertEquals(-5, counted.delta(counted.lines[0], 5))
        assertEquals(0, counted.delta(counted.lines[0], 0))
        assertEquals(4, document(DocumentType.IN, "cola" to 4).let { it.delta(it.lines[0], 5) })
        assertEquals(-4, document(DocumentType.OUT, "cola" to 4).let { it.delta(it.lines[0], 5) })
        // Only a receipt with money is paid for, and what is owed later is owed to a supplier.
        val paid = DocumentPayment.Paid(PaymentMethod.CASH)
        val later = DocumentPayment.Later(LocalDate.parse("2026-10-02"))
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) {
            document(DocumentType.OUT, "cola" to 1, supplierId = "s", payment = later)
        }
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) {
            document(DocumentType.ADJUST, "cola" to 1, payment = paid)
        }
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) {
            document(DocumentType.IN, "cola" to 1, cost = 0, supplierId = "s", payment = paid)
        }
        assertEquals(
            "supplierId",
            fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) {
                document(DocumentType.IN, "cola" to 1, payment = later)
            }.params["field"],
        )
        assertEquals(paid, document(DocumentType.IN, "cola" to 1, payment = paid).header.payment)
        assertEquals(later, document(DocumentType.IN, "cola" to 1, supplierId = "s", payment = later).header.payment)
    }

    @Test fun `a payment names a method when paid and a due date only when paid later`() {
        assertEquals(
            DocumentPayment.Paid(PaymentMethod.BANK_TRANSFER),
            DocumentPayment.of(PaymentMode.PAID, PaymentMethod.BANK_TRANSFER, null),
        )
        assertEquals(DocumentPayment.Later(null), DocumentPayment.of(PaymentMode.LATER, null, null))
        assertEquals(
            "payment.method",
            fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) {
                DocumentPayment.of(PaymentMode.PAID, PaymentMethod.OTA_COLLECT, null)
            }.params["field"],
        )
        assertEquals(
            "payment.method",
            fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) { DocumentPayment.of(PaymentMode.PAID, null, null) }
                .params["field"],
        )
        assertEquals(
            "payment.dueDate",
            fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) {
                DocumentPayment.of(PaymentMode.PAID, PaymentMethod.CASH, LocalDate.parse("2026-10-02"))
            }.params["field"],
        )
        assertEquals(
            "payment.method",
            fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) {
                DocumentPayment.of(PaymentMode.LATER, PaymentMethod.CASH, null)
            }.params["field"],
        )
    }

    @Test fun `a receipt with money posts only once it says how it is paid`() {
        val unchosen = document(DocumentType.IN, "cola" to 4)
        assertEquals(
            "payment",
            fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) { unchosen.post(actor, now) }.params["field"],
        )
        assertEquals(DocumentStatus.DRAFT, unchosen.status)
        assertEquals(
            DocumentStatus.POSTED,
            unchosen
                .revise(
                    unchosen.header.copy(payment = DocumentPayment.Paid(PaymentMethod.CASH)),
                    unchosen.lines,
                    now,
                ).post(actor, now)
                .status,
        )
        // Nothing is owed on a free receipt or on a document that is not a receipt.
        assertEquals(DocumentStatus.POSTED, document(DocumentType.IN, "cola" to 4, cost = 0).post(actor, now).status)
        assertEquals(DocumentStatus.POSTED, document(DocumentType.OUT, "cola" to 4).post(actor, now).status)
        assertEquals(DocumentStatus.POSTED, document(DocumentType.ADJUST, "cola" to 4).post(actor, now).status)
    }

    @Test fun `documents post once and void with a reason`() {
        val draft = document(DocumentType.IN, "cola" to 4, cost = 0)
        val posted = draft.post(actor, now)
        assertEquals(DocumentStatus.POSTED, posted.status)
        assertEquals(actor, posted.postedBy)
        fails("INVENTORY_DOCUMENT_NOT_DRAFT") { posted.post(actor, now) }
        fails("INVENTORY_DOCUMENT_NOT_DRAFT") { posted.revise(posted.header, posted.lines, now) }
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) { posted.void(" ", actor, now) }
        val voided = posted.void("Wrong supplier", actor, now)
        assertEquals(DocumentStatus.VOID, voided.status)
        assertEquals("Wrong supplier", voided.voidReason)
        fails("INVENTORY_CONFLICT") { voided.void("again", actor, now) }
        assertEquals(DocumentStatus.VOID, draft.void("Not needed", actor, now).status)
        // Posting then voiding restores the stock exactly.
        val stock = book(cola)
        val applied = stock.apply("cola", posted.delta(posted.lines[0], 5), MovementSource.DOCUMENT, posted.id, StockBook.NEGATIVE)
        stock.apply("cola", -applied.qtyDelta, MovementSource.DOCUMENT_VOID, posted.id, StockBook.NEGATIVE_ON_VOID)
        assertEquals(5, stock.stock("cola"))
    }

    @Test fun `a document applies its increases before its decreases whatever the line order`() {
        // ADJUST −3 then +5 of an empty item: the whole document nets +2, so it posts.
        val adjust = document(DocumentType.ADJUST, "beer" to -3, "beer" to 5).post(actor, now)
        val stock = book(beer)
        val changes = adjust.changes(stock::stock)
        assertEquals(listOf("l-1" to 5, "l-0" to -3), changes.map { (line, delta) -> line.id to delta })
        val posted =
            changes.map { (line, delta) ->
                stock.apply(line.itemId, delta, MovementSource.DOCUMENT, adjust.id, StockBook.NEGATIVE, line.unitCost)
            }
        assertEquals(2, stock.stock("beer"))
        // The void reverses the −3 first (+3), then the +5, whatever order the ledger returns them in.
        assertEquals(listOf(-3, 5), adjust.reversal(posted.reversed()).map { it.qtyDelta })
        adjust.reversal(posted.reversed()).forEach {
            stock.apply(it.itemId, -it.qtyDelta, MovementSource.DOCUMENT_VOID, adjust.id, StockBook.NEGATIVE_ON_VOID)
        }
        assertEquals(0, stock.stock("beer"))
        // Lines that skip (a stocktake matching the stock) are left out; a real net shortfall still fails.
        val counted = document(DocumentType.STOCKTAKE, "cola" to 5, "beer" to 2)
        assertEquals(listOf("beer" to 2), counted.changes(book(cola, beer)::stock).map { (line, delta) -> line.itemId to delta })
        val short = document(DocumentType.ADJUST, "beer" to -6, "beer" to 5)
        val shortBook = book(beer)
        fails(StockBook.NEGATIVE) {
            short.changes(shortBook::stock).forEach { (line, delta) ->
                shortBook.apply(line.itemId, delta, MovementSource.DOCUMENT, short.id, StockBook.NEGATIVE)
            }
        }
    }

    @Test fun `orders move forward and are paid by folio or on the spot`() {
        val walkIn = order()
        assertEquals(40_000, walkIn.total)
        assertEquals("Walk-in guest", walkIn.customerName)
        val preparing = walkIn.advance(OrderStatus.PREPARING, now)
        assertEquals(1, preparing.version)
        fails(ServiceOrder.TRANSITION) { preparing.advance(OrderStatus.PREPARING, now) }
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) { preparing.advance(OrderStatus.CANCELLED, now) }
        val served = preparing.advance(OrderStatus.SERVED, now)
        assertEquals(now, served.servedAt)
        fails(ServiceOrder.TRANSITION) { served.advance(OrderStatus.SERVED, now) }
        fails("INVENTORY_ORDER_PAYMENT_REQUIRED") { served.settlementMethod(null) }
        assertEquals(PaymentMethod.CASH, served.settlementMethod(PaymentMethod.CASH))
        assertEquals(PaymentMethod.CARD, order(method = PaymentMethod.CARD).settlementMethod(null))
        val free = order(items = arrayOf(cola.copy(details = details("Water", 0)) to 1))
        assertNull(free.settlementMethod(null))
        val inHouse = order(InventoryBooking("bk-1", "BK-1", BookingStatus.CHECKED_IN))
        assertNull(inHouse.settlementMethod(null))
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) { inHouse.settlementMethod(PaymentMethod.CASH) }
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) {
            order(InventoryBooking("bk-1", "BK-1", BookingStatus.CHECKED_IN), PaymentMethod.CASH)
        }
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) {
            OrderItem.price("i", "order-1", cola.copy(active = false), 1, now)
        }
    }

    @Test fun `orders are edited by version and cancelled with a reason`() {
        val walkIn = order()
        fails("INVENTORY_STALE_VERSION") { walkIn.requireVersion(3) }
        val edited = walkIn.revise("less ice", listOf(OrderItem.price("i-9", "order-1", beer, 1, walkIn.createdAt)), now)
        assertEquals(20_000, edited.total)
        assertEquals(1, edited.version)
        assertEquals(mapOf("beer" to 1), edited.quantities())
        val served = edited.advance(OrderStatus.SERVED, now)
        fails(ServiceOrder.TRANSITION) { served.revise(null, null, now) }
        val booked = order(InventoryBooking("bk-1", "BK-1", BookingStatus.CHECKED_IN)).advance(OrderStatus.SERVED, now)
        assertEquals(40_000, booked.revise(null, null, now).total)
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) { served.cancel(null, now) }
        val cancelled = served.cancel("Guest left", now)
        assertEquals(OrderStatus.CANCELLED, cancelled.status)
        assertEquals("Guest left", cancelled.cancelReason)
        fails(ServiceOrder.TRANSITION) { cancelled.cancel("again", now) }
        fails(ServiceOrder.TRANSITION) { cancelled.revise(null, null, now) }
        assertTrue(
            booked
                .charges()
                .single()
                .description
                .startsWith("SO26-0001 cola x2"),
        )
    }

    @Test fun `a booking order charges its items with VAT and its items without on separate lines`() {
        val beer = goods("beer", stock = 5).copy(details = ItemDetails.of(ItemType.GOODS, "beer", ItemGroup.FNB, "chai", 30_000, true, 2))
        val booked = order(InventoryBooking("bk-1", "BK-1", BookingStatus.CHECKED_IN), null, cola to 2, beer to 1)
        assertEquals(listOf(false, true), booked.items.map { it.hasVat })
        assertEquals(
            listOf(ServiceCharge(true, "SO26-0001 beer x1", 30_000), ServiceCharge(false, "SO26-0001 cola x2", 40_000, 2)),
            booked.charges(),
        )
        // One item at one price posts its real quantity and unit price; several items stay one line of one unit.
        assertEquals(20_000, booked.charges().last().unitAmount)
        val mixed = order(items = arrayOf(beer to 2, beer.copy(id = "wine", details = beer.details) to 1))
        assertEquals(listOf(1), mixed.charges().map { it.quantity })
        assertEquals(ServiceCharge(true, "SO26-0001 beer x2", 0), ServiceCharge(true, "SO26-0001 beer x2", 60_000, 2).cleared())
        assertEquals(listOf(true), order(items = arrayOf(beer to 2)).charges().map { it.hasVat })
    }

    @Test fun `a guest order follows its delivery task and the desk only cancels it`() {
        val guest = GuestOrder("stay", "task", GuestSettlement.CASH)
        val placed = order(InventoryBooking("bk-1", "BK-1", BookingStatus.CHECKED_IN)).copy(guest = guest)
        order(InventoryBooking("bk-1", "BK-1", BookingStatus.CHECKED_IN)).requireDeskManaged()
        val managed = fails("INVENTORY_ORDER_GUEST_MANAGED") { placed.requireDeskManaged() }
        assertEquals(mapOf("from" to "NEW"), managed.params)
        val served = placed.delivered(now, "maid", false, 40_000)
        assertEquals(listOf(OrderStatus.SERVED, now, null), listOf(served.status, served.servedAt, served.guest?.cash))
        fails(ServiceOrder.TRANSITION) { served.delivered(now, "maid", false, 40_000) }
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) { order().delivered(now, "maid", null, 0) }
        val native = order().copy(guest = guest)
        assertEquals(null, native.bookingId)
        assertEquals("stay", native.reservationId)
        assertEquals(false, native.walkIn)
        fails("INVENTORY_ORDER_GUEST_MANAGED") { native.requireDeskManaged() }
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) { native.copy(paymentMethod = PaymentMethod.CASH) }
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) { GuestOrder("stay", " ", GuestSettlement.ROOM) }
        assertEquals("Khách", placed.cancel("Khách", now).cancelReason)
    }

    @Test fun `the housekeeper says whether a cash guest paid and reception receives that cash once`() {
        val booking = InventoryBooking("bk-1", "BK-1", BookingStatus.CHECKED_IN)
        val cashOrder = order(booking).copy(guest = GuestOrder("stay", "task", GuestSettlement.CASH))
        val asked = fails(ServiceOrder.CASH_ANSWER_REQUIRED) { cashOrder.delivered(now, "maid", null, 43_200) }
        assertEquals(mapOf("total" to 43_200L), asked.params)
        val collected = cashOrder.delivered(now, "maid", true, 43_200)
        assertEquals(GuestCash("maid", 43_200, now), collected.guest?.cash)
        assertEquals(collected.guest?.cash, collected.pendingCash())
        val held = fails("INVENTORY_ORDER_CASH_PENDING") { collected.cancel("Khách đổi ý", now) }
        assertEquals(mapOf("amount" to 43_200L), held.params)
        val received = collected.cashReceived("payment-1", now.plusSeconds(60))
        assertEquals(GuestCash("maid", 43_200, now, "payment-1", now.plusSeconds(60)), received.guest?.cash)
        assertEquals(collected.version + 1, received.version)
        fails("INVENTORY_ORDER_CASH_NOT_PENDING") { received.cashReceived("payment-2", now) }
        assertEquals(OrderStatus.CANCELLED, received.cancel("Khách đổi ý", now).status)
        assertEquals(null, cashOrder.delivered(now, "maid", false, 43_200).guest?.cash)
        assertEquals(null, cashOrder.delivered(now, "maid", null, 0).guest?.cash)
        val roomOrder = order(booking).copy(guest = GuestOrder("stay", "task", GuestSettlement.ROOM))
        assertEquals(null, roomOrder.delivered(now, "maid", null, 43_200).guest?.cash)
        fails("INVENTORY_ORDER_CASH_NOT_PENDING") { roomOrder.delivered(now, "maid", null, 43_200).pendingCash() }
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) {
            GuestOrder("stay", "task", GuestSettlement.ROOM, GuestCash("maid", 1, now))
        }
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) { GuestCash("maid", 1, now, "payment-1") }
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) { GuestCash("maid", 0, now) }
    }

    @Test fun `a guest order takes its type from its item groups`() {
        assertEquals(OrderType.FNB, OrderType.of(listOf(ItemGroup.FNB, ItemGroup.MINIBAR)))
        assertEquals(OrderType.SPA, OrderType.of(listOf(ItemGroup.SPA, ItemGroup.SPA)))
        assertEquals(OrderType.LAUNDRY, OrderType.of(listOf(ItemGroup.LAUNDRY)))
        assertEquals(OrderType.TRANSPORT, OrderType.of(listOf(ItemGroup.TRANSPORT)))
        assertEquals(OrderType.OTHER, OrderType.of(listOf(ItemGroup.FNB, ItemGroup.SPA)))
        assertEquals(OrderType.OTHER, OrderType.of(listOf(ItemGroup.OTHER)))
    }

    @Test fun `a guest sees the price billing will charge with VAT`() {
        assertEquals(21_600, GuestPrice.of(20_000, true, 8))
        assertEquals(20_000, GuestPrice.of(20_000, false, 8))
        assertEquals(20_000, GuestPrice.of(20_000, true, 0))
        assertEquals(1_001, GuestPrice.of(910, true, 10))
        val beer = goods("beer", stock = 5).copy(details = ItemDetails.of(ItemType.GOODS, "beer", ItemGroup.FNB, "chai", 30_000, true, 2))
        val booked = order(InventoryBooking("bk-1", "BK-1", BookingStatus.CHECKED_IN), null, cola to 2, beer to 1)
        assertEquals(70_000, booked.guestTotal())
        val accepted = booked.copy(vatPercent = 8)
        assertEquals(72_400, accepted.guestTotal())
        assertEquals(8, accepted.charges().first { it.hasVat }.vatPercent)
        val exempt = booked.copy(vatPercent = null)
        assertEquals(70_000, exempt.guestTotal())
        assertTrue(exempt.charges().all { it.vatPercent == null })
        assertEquals(booked.charges().map { it.hasVat }, exempt.charges().map { it.hasVat })
        val zeroRated = booked.copy(vatPercent = 0)
        assertEquals(70_000, zeroRated.guestTotal())
        assertEquals(0, zeroRated.charges().first { it.hasVat }.vatPercent)
    }

    @Test fun `quantity edit keeps accepted price name and tax while a new item uses its current price`() {
        val original = order(items = arrayOf(cola to 2))
        val expensive = cola.copy(details = ItemDetails.of(ItemType.GOODS, "Renamed", ItemGroup.FNB, "chai", 99_000, true, 2))
        val currentBeer = beer.copy(details = ItemDetails.of(ItemType.GOODS, "New beer", ItemGroup.FNB, "chai", 35_000, true, 2))
        var next = 0
        val lines =
            original.priceRevision(
                listOf(OrderItemInput(cola.id, 3), OrderItemInput(beer.id, 1)),
                mapOf(cola.id to expensive, beer.id to currentBeer),
                now.plusSeconds(60),
                { "edited-${++next}" },
            )
        assertEquals(listOf(20_000L, 35_000L), lines.map { it.unitPrice })
        assertEquals(listOf(false, true), lines.map { it.hasVat })
        assertEquals(listOf("cola", "New beer"), lines.map { it.itemName })
        assertEquals(listOf(60_000L, 35_000L), lines.map { it.lineTotal })
        val inactive = expensive.copy(active = false)
        assertEquals(
            20_000L,
            original
                .priceRevision(listOf(OrderItemInput(cola.id, 1)), mapOf(cola.id to inactive), now, {
                    "reduced"
                })
                .single()
                .unitPrice,
        )
        assertThrows(InventoryFailure::class.java) {
            original.priceRevision(listOf(OrderItemInput(cola.id, 3)), mapOf(cola.id to inactive), now, { "increased" })
        }
    }

    @Test fun `an order whose item quantities overflow is refused instead of adding stock`() {
        val free = cola.copy(details = details("Water", 0))
        // Two lines of 2 000 000 000 wrapped to −294 967 296, so serving the order would have raised the stock.
        fails("INVENTORY_INVALID_INPUT", InventoryFailureKind.INVALID_INPUT) {
            order(items = arrayOf(free to 2_000_000_000, free to 2_000_000_000))
        }
    }
}
