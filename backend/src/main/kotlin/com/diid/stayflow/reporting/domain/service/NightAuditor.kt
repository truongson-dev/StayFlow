package com.diid.stayflow.reporting.domain.service

import com.diid.stayflow.reporting.domain.model.CashShiftFact
import com.diid.stayflow.reporting.domain.model.InHouseBookingFact
import com.diid.stayflow.reporting.domain.model.NightAudit
import com.diid.stayflow.reporting.domain.model.NightAuditFigures
import com.diid.stayflow.reporting.domain.model.NightAuditItem
import com.diid.stayflow.reporting.domain.model.NightAuditKind
import com.diid.stayflow.reporting.domain.model.PendingInvoiceFact
import com.diid.stayflow.reporting.domain.model.RoomBookingFact
import com.diid.stayflow.reporting.domain.model.RoomFact
import com.diid.stayflow.reporting.domain.model.StaleTaskFact
import com.diid.stayflow.reporting.domain.model.StayHistoryCoverage
import java.time.Duration
import java.time.Instant
import java.time.LocalDate

/** Read-only checks of contract 08 §4; nothing is closed or corrected. */
object NightAuditor {
    val STALE_AFTER: Duration = Duration.ofHours(24)
    val AVAILABLE_STATUSES = setOf("READY", "DIRTY")
    const val OCCUPIED = "OCCUPIED"

    private fun InHouseBookingFact.auditReservationCode(): String? {
        if (reservationId == null) return null
        return reservationCode ?: code.takeIf { bookingId == null }
    }

    fun audit(input: NightAuditInput): NightAudit {
        val rooms = input.rooms.filter { it.active }.sortedBy { it.code }
        val roomCodes = input.rooms.associate { it.id to it.code }
        val inHouse = input.bookings.associate { it.roomId to it.inHouse }
        val items = mutableListOf<NightAuditItem>()
        if (input.live) {
            rooms
                .filter { it.status == OCCUPIED && inHouse[it.id].isNullOrEmpty() && it.id !in input.roomsWithStay }
                .forEach { items += NightAuditItem(NightAuditKind.OCCUPIED_NO_GUEST, it.id, it.code) }
            rooms.filter { it.status in AVAILABLE_STATUSES }.forEach { room ->
                inHouse[room.id].orEmpty().forEach {
                    items +=
                        NightAuditItem(
                            NightAuditKind.AVAILABLE_WITH_GUEST,
                            room.id,
                            room.code,
                            it.bookingId,
                            it.code.takeIf { _ -> it.bookingId != null },
                            reservationId = it.reservationId,
                            reservationCode = it.auditReservationCode(),
                        )
                }
            }
        }
        input.staleHousekeeping.forEach {
            items +=
                NightAuditItem(
                    NightAuditKind.HOUSEKEEPING_OVER_24H,
                    it.roomId,
                    it.roomId?.let(roomCodes::get),
                    referenceId = it.taskId,
                    since = it.createdAt,
                )
        }
        input.bookings.sortedBy { roomCodes[it.roomId] ?: it.roomId }.forEach { room ->
            room.inHouse.filter { it.overdue }.forEach {
                items +=
                    NightAuditItem(
                        NightAuditKind.OVERDUE_CHECKOUT,
                        room.roomId,
                        roomCodes[room.roomId],
                        it.bookingId,
                        it.code.takeIf { _ -> it.bookingId != null },
                        since = it.checkOutAt,
                        reservationId = it.reservationId,
                        reservationCode = it.auditReservationCode(),
                    )
            }
        }
        input.openShift?.takeIf { it.businessDate.isBefore(input.date) }?.let {
            items += NightAuditItem(NightAuditKind.CASH_SHIFT_NOT_CLOSED, referenceId = it.id, since = it.openedAt)
        }
        input.pendingInvoices
            .filter { it.since.isBefore(input.asOf.minus(STALE_AFTER)) }
            .forEach { items += NightAuditItem(NightAuditKind.EINVOICE_STUCK, referenceId = it.id, since = it.since) }
        val counts = items.groupingBy { it.kind }.eachCount()
        return NightAudit(
            input.date,
            input.now,
            input.asOf,
            NightAuditKind.entries.associateWith { kind ->
                when (kind) {
                    NightAuditKind.HOUSEKEEPING_OVER_24H -> input.staleHousekeepingTotal
                    NightAuditKind.EINVOICE_STUCK -> input.pendingInvoiceTotal
                    else -> (counts[kind] ?: 0).toLong()
                }
            },
            items,
            input.figures,
            input.stayHistoryCoverage.complete,
            input.stayHistoryCoverage.knownFrom,
        )
    }
}

/**
 * Facts as of [asOf] (R6-web-05): [now] for the current calendar window, its end for a historical one.
 * This does not establish Finance accounting close. [figures] are the
 * date's revenue and occupancy figures ([ReportBuilders.nightAuditFigures]); [bookings] the in-house bookings per room;
 * [roomsWithStay] are rooms holding a live guest stay; [staleHousekeeping] are house-keeping tasks open for more than
 * [NightAuditor.STALE_AFTER]; [openShift] is the cash shift open at [asOf]; [pendingInvoices] those pending now, stuck
 * at [asOf] when unchanged since a day before it. Room statuses keep no history, so the two room checks run only [live].
 */
data class NightAuditInput(
    val date: LocalDate,
    val now: Instant,
    val asOf: Instant,
    val rooms: List<RoomFact>,
    val bookings: List<RoomBookingFact>,
    val roomsWithStay: Set<String>,
    val staleHousekeeping: List<StaleTaskFact>,
    val openShift: CashShiftFact?,
    val pendingInvoices: List<PendingInvoiceFact>,
    val figures: NightAuditFigures,
    val staleHousekeepingTotal: Long = staleHousekeeping.size.toLong(),
    val pendingInvoiceTotal: Long = pendingInvoices.count { it.since.isBefore(asOf.minus(NightAuditor.STALE_AFTER)) }.toLong(),
    val stayHistoryCoverage: StayHistoryCoverage =
        StayHistoryCoverage(true, null),
) {
    val live get() = asOf == now
}
