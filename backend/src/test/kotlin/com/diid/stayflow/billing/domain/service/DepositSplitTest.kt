package com.diid.stayflow.billing.domain.service

import com.diid.stayflow.billing.domain.model.BillingActorRef
import com.diid.stayflow.billing.domain.model.Payment
import com.diid.stayflow.billing.domain.model.PaymentIdempotency
import com.diid.stayflow.billing.domain.model.PaymentKind
import com.diid.stayflow.billing.domain.model.PaymentMethod
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.Instant

class DepositSplitTest {
    private val now = Instant.parse("2026-09-25T03:00:00Z")
    private val rooms = listOf(DepositRoom("a", 500_000), DepositRoom("b", 1_000_000))

    private fun payment(
        id: String,
        amount: Long,
        kind: PaymentKind = PaymentKind.PAYMENT,
        room: String? = null,
        source: String? = null,
        method: PaymentMethod = PaymentMethod.CARD,
        debt: String? = null,
    ) = Payment(
        id,
        "hotel",
        "folio",
        kind,
        method,
        amount,
        PaymentIdempotency("key-$id", "print-$id"),
        null,
        null,
        "cash-$id".takeIf { debt == null },
        null,
        debt,
        BillingActorRef("OWNER", "owner"),
        now,
        now,
        now,
        sourcePaymentId = source,
        reservationId = room,
    )

    @Test fun `group money splits by room price and the last room takes the remainder`() {
        val plan = DepositSplit.plan(listOf(payment("p", 300_001)), rooms, 0)
        assertEquals(listOf(DepositShare("p", "a", 100_000), DepositShare("p", "b", 200_001)), plan)
    }

    @Test fun `money labelled for a live room goes wholly to it`() {
        val plan = DepositSplit.plan(listOf(payment("p", 300_000, room = "a")), rooms, 0)
        assertEquals(listOf(DepositShare("p", "a", 300_000)), plan)
    }

    @Test fun `money labelled for a room that left counts as the group's`() {
        val plan = DepositSplit.plan(listOf(payment("p", 300_000, room = "gone")), rooms, 0)
        assertEquals(listOf(DepositShare("p", "a", 100_000), DepositShare("p", "b", 200_000)), plan)
    }

    @Test fun `a group without room prices splits evenly`() {
        val free = listOf(DepositRoom("a", 0), DepositRoom("b", 0))
        assertEquals(
            listOf(DepositShare("p", "a", 150), DepositShare("p", "b", 151)),
            DepositSplit.plan(listOf(payment("p", 301)), free, 0),
        )
    }

    @Test fun `lines staying behind hold back their amount before anything is split`() {
        val plan = DepositSplit.plan(listOf(payment("p", 300_000)), rooms, 150_000)
        assertEquals(listOf(DepositShare("p", "a", 50_000), DepositShare("p", "b", 100_000)), plan)
    }

    @Test fun `what is held back never reaches past the group's money`() {
        assertEquals(emptyList<DepositShare>(), DepositSplit.plan(listOf(payment("p", 100_000)), rooms, 150_000))
    }

    @Test fun `only what a payment still holds after its refunds is split`() {
        val plan =
            DepositSplit.plan(
                listOf(payment("p", 300_000), payment("r", 150_000, PaymentKind.REFUND, method = PaymentMethod.CARD)),
                rooms,
                0,
            )
        assertEquals(listOf(DepositShare("p", "a", 50_000), DepositShare("p", "b", 100_000)), plan)
    }

    @Test fun `a refund on account lowers the payment of its receivable, not the newest desk payment`() {
        val plan =
            DepositSplit.plan(
                listOf(
                    payment("company", 300_000, method = PaymentMethod.DIRECT_BILL, debt = "debt"),
                    payment("desk", 300_000),
                    payment("r", 150_000, PaymentKind.REFUND, method = PaymentMethod.DIRECT_BILL, debt = "debt"),
                ),
                rooms,
                0,
            )
        assertEquals(150_000, plan.filter { it.paymentId == "company" }.sumOf { it.amount })
        assertEquals(300_000, plan.filter { it.paymentId == "desk" }.sumOf { it.amount })
    }

    @Test fun `every unit of the group's money lands exactly once`() {
        val funds = listOf(payment("a1", 77_777), payment("a2", 11, room = "a"), payment("b1", 3, room = "b"))
        val plan = DepositSplit.plan(funds, rooms + DepositRoom("c", 333_333), 0)
        assertEquals(77_791L, plan.sumOf { it.amount })
    }
}
