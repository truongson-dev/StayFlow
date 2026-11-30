package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.BookingAudit
import com.diid.stayflow.booking.application.port.outbound.BookingAuditEvent
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingHistoryAction
import com.diid.stayflow.booking.domain.model.BookingHistoryEntry
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import java.util.UUID

/**
 * Saves a booking's new state and writes what happened to its history and the audit log. It sits apart from [BookingDesk]
 * so that a hold confirmed by a payment needs no part of the desk: the desk reaches Billing's payments when a booking
 * closes owing money, and a payment reaches back here.
 */
class BookingJournal(
    private val bookings: BookingRepository,
    private val audit: BookingAudit,
) {
    fun save(next: Booking) {
        if (!bookings.update(next)) {
            conflict(
                "Booking changed; reload it",
                "BOOKING_STALE_VERSION",
                mapOf("version" to next.version - 1),
            )
        }
    }

    fun record(
        scope: BookingScope,
        booking: Booking,
        action: BookingHistoryAction,
        detail: Map<String, Any?>,
    ) {
        val historyId = UUID.randomUUID().toString()
        bookings.appendHistory(
            BookingHistoryEntry(historyId, scope.id, booking.id, action, scope.actor, detail, scope.now),
        )
        val links =
            bookings.rooms(scope.id, listOf(booking.id)).flatMap { row ->
                listOfNotNull(row.roomId?.let { "room" to it }, row.reservationId?.let { "reservation" to it })
            }
        val linkedRooms =
            listOf("fromRoomId", "toRoomId", "previousRoomId", "roomId").mapNotNull { key ->
                (detail[key] as? String)?.let { "room" to it }
            }
        val changed =
            (detail["changes"] as? Map<*, *>)
                ?.entries
                ?.associate { entry ->
                    val value = entry.value
                    entry.key.toString() to
                        if (value is Map<*, *> && value.containsKey("from") && value.containsKey("to")) {
                            mapOf("before" to value["from"], "after" to value["to"])
                        } else {
                            value
                        }
                }.orEmpty()
                .toMutableMap()
        if (detail.containsKey("from") &&
            detail.containsKey("to")
        ) {
            changed["status"] = mapOf("before" to detail["from"], "after" to detail["to"])
        }
        if (detail.containsKey("fromRoomId")) changed["roomId"] = mapOf("before" to detail["fromRoomId"], "after" to detail["toRoomId"])
        val actionCode =
            when {
                action == BookingHistoryAction.CHECKOUT_STEP -> "booking.checkout_${detail.getValue("step")}"
                else -> "booking.${action.value}"
            }
        audit.record(
            BookingAuditEvent(
                scope.id,
                actionCode,
                scope.actor?.type ?: "SYSTEM",
                scope.actor?.id,
                "booking",
                booking.id,
                scope.now,
                changes = changed,
                details = detail.filterKeys { it != "changes" } + mapOf("bookingCode" to booking.code),
                links = (links + linkedRooms).distinct(),
                deduplicationKey = "booking-history:$historyId",
            ),
        )
    }
}
