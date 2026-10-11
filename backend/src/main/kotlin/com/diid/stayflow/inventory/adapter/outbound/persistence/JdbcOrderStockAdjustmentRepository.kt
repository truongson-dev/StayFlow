package com.diid.stayflow.inventory.adapter.outbound.persistence

import com.diid.stayflow.inventory.domain.model.InventoryActorRef
import com.diid.stayflow.inventory.domain.model.OrderStockAdjustment
import com.diid.stayflow.inventory.domain.model.OrderStockDisposition
import com.diid.stayflow.inventory.domain.model.OrderStockDispositionLine
import com.diid.stayflow.inventory.domain.port.outbound.OrderStockAdjustmentRepository
import org.springframework.jdbc.core.JdbcTemplate

/** Append-only physical reconciliation, persisted in the order/folio/stock transaction. */
class JdbcOrderStockAdjustmentRepository(
    private val jdbc: JdbcTemplate,
) : OrderStockAdjustmentRepository {
    override fun append(adjustment: OrderStockAdjustment) {
        jdbc.batchUpdate(
            "INSERT INTO service_order_stock_adjustments " +
                "(accommodation_id, order_id, order_version, item_id, returned_qty, consumed_qty, wasted_qty, " +
                "reason, actor_type, actor_id, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            adjustment.disposition.items.map { line ->
                arrayOf<Any?>(
                    adjustment.accommodationId,
                    adjustment.orderId,
                    adjustment.orderVersion,
                    line.itemId,
                    line.returnedQty,
                    line.consumedQty,
                    line.wastedQty,
                    adjustment.disposition.reason,
                    adjustment.actor.type,
                    adjustment.actor.id,
                    adjustment.occurredAt.sql(),
                )
            },
        )
    }

    override fun list(
        accommodationId: String,
        orderId: String,
    ): List<OrderStockAdjustment> =
        jdbc
            .query(
                "SELECT * FROM service_order_stock_adjustments WHERE accommodation_id=? AND order_id=? ORDER BY order_version DESC,item_id",
                { r, _ ->
                    OrderStockAdjustment(
                        accommodationId,
                        orderId,
                        r.getLong("order_version"),
                        OrderStockDisposition(
                            r.getString("reason"),
                            listOf(
                                OrderStockDispositionLine(
                                    r.getString("item_id"),
                                    r.getInt("returned_qty"),
                                    r.getInt("consumed_qty"),
                                    r.getInt("wasted_qty"),
                                ),
                            ),
                        ),
                        InventoryActorRef(r.getString("actor_type"), r.getString("actor_id")),
                        r.instant("occurred_at"),
                    )
                },
                accommodationId,
                orderId,
            ).groupBy { it.orderVersion }
            .values
            .map { rows ->
                rows.first().copy(disposition = rows.first().disposition.copy(items = rows.flatMap { it.disposition.items }))
            }
}
