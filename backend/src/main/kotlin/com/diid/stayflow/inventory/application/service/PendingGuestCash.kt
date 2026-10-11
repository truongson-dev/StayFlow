package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.outbound.InventoryBookings
import com.diid.stayflow.inventory.application.port.outbound.InventoryGuestStays
import com.diid.stayflow.inventory.application.port.outbound.InventoryStaffNames
import com.diid.stayflow.inventory.application.result.PendingGuestCashResult
import com.diid.stayflow.inventory.domain.port.outbound.ServiceOrderRepository

/** Guest order cash housekeepers still hold, with the names reception recognises: staff, booking code and room. */
class PendingGuestCash(
    private val orders: ServiceOrderRepository,
    private val bookings: InventoryBookings,
    private val stays: InventoryGuestStays,
    private val names: InventoryStaffNames,
) {
    fun list(
        scope: InventoryScope,
        bookingId: String?,
        reservationId: String? = null,
    ): List<PendingGuestCashResult> {
        val pending = orders.pendingCash(scope.id, bookingId, reservationId)
        val staff = pending.mapNotNull { it.guest?.cash?.collectedBy }.distinct().associateWith { names.name(scope.id, it) }
        val codes = pending.mapNotNull { it.bookingId }.distinct().associateWith { bookings.find(scope.id, it)?.code }
        val rooms = pending.mapNotNull { it.reservationId }.distinct().associateWith { stays.find(scope.id, it)?.roomId }
        return pending.map { order ->
            val guest = requireNotNull(order.guest) { "Pending cash belongs to a guest order" }
            val cash = requireNotNull(guest.cash) { "Pending cash is collected" }
            val bookingId = order.bookingId
            PendingGuestCashResult(
                order.id,
                order.code,
                bookingId,
                codes[bookingId],
                rooms[guest.reservationId],
                cash.collectedBy,
                staff[cash.collectedBy],
                cash.amount,
                cash.collectedAt,
            )
        }
    }
}
