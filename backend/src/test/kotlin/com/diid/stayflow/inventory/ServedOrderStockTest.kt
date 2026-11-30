package com.diid.stayflow.inventory

import com.diid.stayflow.inventory.domain.exception.InventoryFailure
import com.diid.stayflow.inventory.domain.model.OrderStockDisposition
import com.diid.stayflow.inventory.domain.model.OrderStockDispositionLine
import com.diid.stayflow.inventory.domain.service.ServedOrderStock
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class ServedOrderStockTest {
    @Test fun `cancelling ten goods returns only two with consumed and damaged units kept out of stock`() {
        val plan =
            ServedOrderStock.plan(
                mapOf("water" to 10),
                emptyMap(),
                setOf("water"),
                disposition(OrderStockDispositionLine("water", 2, 5, 3)),
            )
        assertEquals(emptyMap<String, Int>(), plan.issue)
        assertEquals(mapOf("water" to 2), plan.returnToStock)
    }

    @Test fun `editing served goods moves only additional and actually returned units`() {
        val plan =
            ServedOrderStock.plan(
                mapOf("water" to 5, "snack" to 2),
                mapOf("water" to 2, "snack" to 4),
                setOf("water", "snack"),
                disposition(OrderStockDispositionLine("water", 1, 1, 1)),
            )
        assertEquals(mapOf("snack" to 2), plan.issue)
        assertEquals(mapOf("water" to 1), plan.returnToStock)
    }

    @Test fun `same quantities or removed services never move stock`() {
        val plan =
            ServedOrderStock.plan(
                mapOf("water" to 2, "massage" to 1),
                mapOf("water" to 2),
                setOf("water"),
                null,
            )
        assertEquals(ServedOrderStock.Plan(emptyMap(), emptyMap()), plan)
    }

    @Test fun `refund cannot silently presume a return or consume unaccounted units`() {
        for (outcome in listOf(
            null,
            disposition(OrderStockDispositionLine("water", 1, 0, 0)),
            disposition(OrderStockDispositionLine("water", 3, 0, 0)),
            disposition(OrderStockDispositionLine("other", 2, 0, 0)),
        )) {
            assertThrows(InventoryFailure::class.java) {
                ServedOrderStock.plan(mapOf("water" to 2), emptyMap(), setOf("water"), outcome)
            }
        }
    }

    @Test fun `physical disposition refuses duplicate negative and overflowing quantities`() {
        assertThrows(InventoryFailure::class.java) {
            disposition(OrderStockDispositionLine("water", 1, 0, 0), OrderStockDispositionLine("water", 1, 0, 0))
        }
        assertThrows(InventoryFailure::class.java) { OrderStockDispositionLine("water", -1, 2, 0) }
        assertThrows(InventoryFailure::class.java) { OrderStockDispositionLine("water", Int.MAX_VALUE, 1, 0) }
        assertThrows(InventoryFailure::class.java) { OrderStockDispositionLine("water", 0, 0, 0) }
        assertThrows(InventoryFailure::class.java) { OrderStockDisposition(" ", listOf(OrderStockDispositionLine("water", 1, 0, 0))) }
    }

    private fun disposition(vararg lines: OrderStockDispositionLine) = OrderStockDisposition("Guest changed order", lines.toList())
}
