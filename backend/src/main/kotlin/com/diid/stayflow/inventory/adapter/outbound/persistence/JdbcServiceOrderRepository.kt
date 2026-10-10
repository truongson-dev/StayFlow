package com.diid.stayflow.inventory.adapter.outbound.persistence

import com.diid.stayflow.inventory.domain.model.GuestCash
import com.diid.stayflow.inventory.domain.model.GuestOrder
import com.diid.stayflow.inventory.domain.model.GuestSettlement
import com.diid.stayflow.inventory.domain.model.InventoryActorRef
import com.diid.stayflow.inventory.domain.model.InventoryPage
import com.diid.stayflow.inventory.domain.model.InventorySlice
import com.diid.stayflow.inventory.domain.model.OrderFilter
import com.diid.stayflow.inventory.domain.model.OrderItem
import com.diid.stayflow.inventory.domain.model.OrderStatus
import com.diid.stayflow.inventory.domain.model.OrderType
import com.diid.stayflow.inventory.domain.model.PaymentMethod
import com.diid.stayflow.inventory.domain.model.ServiceOrder
import com.diid.stayflow.inventory.domain.port.outbound.ServiceOrderRepository
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper

class JdbcServiceOrderRepository(
    private val jdbc: JdbcTemplate,
) : ServiceOrderRepository {
    override fun find(
        accommodationId: String,
        id: String,
        lock: Boolean,
    ): ServiceOrder? =
        withItems(
            accommodationId,
            jdbc.query("$SELECT WHERE accommodation_id = ? AND id = ?${if (lock) " FOR UPDATE" else ""}", HEADER, accommodationId, id),
        ).singleOrNull()

    override fun findByTask(
        accommodationId: String,
        taskId: String,
        lock: Boolean,
    ): ServiceOrder? =
        withItems(
            accommodationId,
            jdbc.query(
                "$SELECT WHERE accommodation_id = ? AND task_id = ?${if (lock) " FOR UPDATE" else ""}",
                HEADER,
                accommodationId,
                taskId,
            ),
        ).singleOrNull()

    override fun list(
        accommodationId: String,
        filter: OrderFilter,
        page: InventoryPage,
    ): InventorySlice<ServiceOrder> {
        val where = InventoryWhere(accommodationId)
        filter.status?.let { where.and("status = ?", it.name) }
        filter.bookingId?.let { where.and("booking_id = ?", it) }
        filter.reservationId?.let { where.and("reservation_id = ?", it) }
        val (sql, args) = where.page("created_at DESC, id DESC", page)
        val slice = InventorySlice.of(jdbc.query(SELECT + sql, HEADER, *args), page)
        return InventorySlice(withItems(accommodationId, slice.items), slice.page, slice.size, slice.hasNext)
    }

    override fun pendingCash(
        accommodationId: String,
        bookingId: String?,
        reservationId: String?,
    ): List<ServiceOrder> =
        withItems(
            accommodationId,
            jdbc.query(
                "$SELECT WHERE accommodation_id = ? AND cash_collected_by IS NOT NULL AND cash_payment_id IS NULL " +
                    "AND (CAST(? AS text) IS NULL OR booking_id = ?) " +
                    "AND (CAST(? AS text) IS NULL OR reservation_id = ?) ORDER BY cash_collected_at, id",
                HEADER,
                accommodationId,
                bookingId,
                bookingId,
                reservationId,
                reservationId,
            ),
        )

    override fun openForBooking(
        accommodationId: String,
        bookingId: String?,
    ): List<ServiceOrder> =
        withItems(
            accommodationId,
            jdbc.query(
                "$SELECT WHERE accommodation_id = ? AND (CAST(? AS text) IS NULL OR booking_id = ?) AND status IN (?, ?) ORDER BY created_at, code",
                HEADER,
                accommodationId,
                bookingId,
                bookingId,
                OrderStatus.NEW.name,
                OrderStatus.PREPARING.name,
            ),
        )

    override fun insert(order: ServiceOrder) {
        jdbc.update(
            "INSERT INTO service_orders (id, accommodation_id, code, type, booking_id, customer_name, status, total, payment_method, " +
                "cash_entry_id, note, served_at, cancelled_at, cancel_reason, version, created_by_actor_type, created_by_actor_id, " +
                "created_at, updated_at, reservation_id, task_id, settlement, vat_percent) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            order.id,
            order.accommodationId,
            order.code,
            order.type.name,
            order.bookingId,
            order.customerName,
            order.status.name,
            order.total,
            order.paymentMethod?.name,
            order.cashEntryId,
            order.note,
            order.servedAt.sqlOrNull(),
            order.cancelledAt.sqlOrNull(),
            order.cancelReason,
            order.version,
            order.createdBy.type,
            order.createdBy.id,
            order.createdAt.sql(),
            order.updatedAt.sql(),
            order.reservationId,
            order.guest?.taskId,
            order.guest?.settlement?.name,
            order.vatPercent,
        )
        insertItems(order.items)
    }

    override fun update(
        order: ServiceOrder,
        expectedVersion: Long,
        replaceItems: Boolean,
    ): Boolean {
        val updated =
            jdbc.update(
                "UPDATE service_orders SET status = ?, total = ?, payment_method = ?, cash_entry_id = ?, note = ?, served_at = ?, " +
                    "cancelled_at = ?, cancel_reason = ?, version = ?, updated_at = ?, cash_collected_by = ?, cash_amount = ?, " +
                    "cash_collected_at = ?, cash_payment_id = ?, cash_received_at = ? " +
                    "WHERE accommodation_id = ? AND id = ? AND version = ?",
                order.status.name,
                order.total,
                order.paymentMethod?.name,
                order.cashEntryId,
                order.note,
                order.servedAt.sqlOrNull(),
                order.cancelledAt.sqlOrNull(),
                order.cancelReason,
                order.version,
                order.updatedAt.sql(),
                order.guest?.cash?.collectedBy,
                order.guest?.cash?.amount,
                order.guest
                    ?.cash
                    ?.collectedAt
                    .sqlOrNull(),
                order.guest?.cash?.paymentId,
                order.guest
                    ?.cash
                    ?.receivedAt
                    .sqlOrNull(),
                order.accommodationId,
                order.id,
                expectedVersion,
            )
        if (updated == 0) return false
        if (replaceItems) {
            jdbc.update("DELETE FROM service_order_items WHERE accommodation_id = ? AND order_id = ?", order.accommodationId, order.id)
            insertItems(order.items)
        }
        return true
    }

    private fun insertItems(items: List<OrderItem>) {
        jdbc.batchUpdate(
            "INSERT INTO service_order_items (id, accommodation_id, order_id, item_id, item_name, qty, unit_price, line_total, " +
                "has_vat, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            items.map {
                arrayOf<Any>(
                    it.id,
                    it.accommodationId,
                    it.orderId,
                    it.itemId,
                    it.itemName,
                    it.qty,
                    it.unitPrice,
                    it.lineTotal,
                    it.hasVat,
                    it.createdAt.sql(),
                )
            },
        )
    }

    private fun withItems(
        accommodationId: String,
        headers: List<Header>,
    ): List<ServiceOrder> {
        if (headers.isEmpty()) return emptyList()
        val items =
            jdbc
                .query(
                    "SELECT id, accommodation_id, order_id, item_id, item_name, qty, unit_price, line_total, has_vat, created_at " +
                        "FROM service_order_items WHERE accommodation_id = ? AND order_id = ANY (?) ORDER BY created_at, id",
                    ITEM,
                    accommodationId,
                    headers.map { it.id }.toTypedArray(),
                ).groupBy { it.orderId }
        return headers.map { it.order(items[it.id].orEmpty()) }
    }

    /** An order row before its items are attached; the domain checks the whole order once they are. */
    private class Header(
        val id: String,
        private val row: (List<OrderItem>) -> ServiceOrder,
    ) {
        fun order(items: List<OrderItem>) = row(items)
    }

    private companion object {
        const val SELECT =
            "SELECT id, accommodation_id, code, type, booking_id, customer_name, status, total, payment_method, cash_entry_id, note, " +
                "served_at, cancelled_at, cancel_reason, version, created_by_actor_type, created_by_actor_id, created_at, updated_at, " +
                "reservation_id, task_id, settlement, cash_collected_by, cash_amount, cash_collected_at, cash_payment_id, " +
                "cash_received_at, vat_percent FROM service_orders"

        val HEADER =
            RowMapper { r, _ ->
                val id = r.getString("id")
                val accommodationId = r.getString("accommodation_id")
                val code = r.getString("code")
                val type = OrderType.valueOf(r.getString("type"))
                val bookingId = r.getString("booking_id")
                val customerName = r.getString("customer_name")
                val status = OrderStatus.valueOf(r.getString("status"))
                val total = r.getLong("total")
                val method = r.getString("payment_method")?.let(PaymentMethod::valueOf)
                val cashEntryId = r.getString("cash_entry_id")
                val note = r.getString("note")
                val servedAt = r.instantOrNull("served_at")
                val cancelledAt = r.instantOrNull("cancelled_at")
                val cancelReason = r.getString("cancel_reason")
                val version = r.getLong("version")
                val createdBy = InventoryActorRef(r.getString("created_by_actor_type"), r.getString("created_by_actor_id"))
                val createdAt = r.instant("created_at")
                val updatedAt = r.instant("updated_at")
                val cash =
                    r.getString("cash_collected_by")?.let {
                        GuestCash(
                            it,
                            r.getLong("cash_amount"),
                            r.instant("cash_collected_at"),
                            r.getString("cash_payment_id"),
                            r.instantOrNull("cash_received_at"),
                        )
                    }
                val guest =
                    r.getString("task_id")?.let {
                        GuestOrder(r.getString("reservation_id"), it, GuestSettlement.valueOf(r.getString("settlement")), cash)
                    }
                val vatPercent = r.getObject("vat_percent") as Int?
                val reservationId = r.getString("reservation_id")
                Header(id) { items ->
                    ServiceOrder(
                        id,
                        accommodationId,
                        code,
                        type,
                        bookingId,
                        customerName,
                        status,
                        total,
                        method,
                        cashEntryId,
                        note,
                        servedAt,
                        cancelledAt,
                        cancelReason,
                        version,
                        items,
                        createdBy,
                        createdAt,
                        updatedAt,
                        guest,
                        vatPercent,
                        reservationId,
                    )
                }
            }

        val ITEM =
            RowMapper { r, _ ->
                OrderItem(
                    r.getString("id"),
                    r.getString("accommodation_id"),
                    r.getString("order_id"),
                    r.getString("item_id"),
                    r.getString("item_name"),
                    r.getInt("qty"),
                    r.getLong("unit_price"),
                    r.getLong("line_total"),
                    r.getBoolean("has_vat"),
                    r.instant("created_at"),
                )
            }
    }
}
