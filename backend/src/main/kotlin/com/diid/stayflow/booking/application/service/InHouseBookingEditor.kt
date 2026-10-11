package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingStays
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingHistoryAction
import com.diid.stayflow.booking.domain.model.BookingRoom
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.BookingSource
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.StayInterval
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import java.time.Instant

/** The fields of a `PATCH` a CHECKED_IN booking receives; [voucherSent] tells an absent voucher from a null one. */
data class InHouseEdit(
    val checkIn: Instant?,
    val checkOut: Instant?,
    val source: BookingSource?,
    val note: String?,
    val voucherSent: Boolean,
    val voucherCode: String?,
    val rooms: List<RoomRequest>?,
)

/**
 * Contract 03 §3 edits of a CHECKED_IN booking, in the caller's transaction: extend `check_out_at`, change PENDING rows,
 * edit the note. Check-in, source and voucher are fixed (`BOOKING_INVALID_STATE`, `params.field`); rows in house or
 * checked out must be listed unchanged and no row is added.
 *
 * ```text
 * extension: lock rooms + types ─► in-house rooms free over [oldOut, newOut) (own stays excluded)
 *            ─► pending rooms free over [now, newOut) ─► type capacity ─► price the added dates of live rows
 *            (priced dates keep their price) ─► ReplaceRoomCharges
 *            ─► ExtendBookingStay per in-house stay (an overdue one reopens)
 * ```
 */
class InHouseBookingEditor(
    private val bookings: BookingRepository,
    private val desk: BookingDesk,
    private val checker: RoomAvailabilityChecker,
    private val catalog: BookingRoomCatalog,
    private val stays: BookingStays,
    private val group: GivenUpGroup,
) {
    fun edit(
        scope: BookingScope,
        current: Booking,
        edit: InHouseEdit,
        note: String?,
    ) {
        if (edit.checkIn != null && edit.checkIn != current.checkInAt) fixed("checkIn")
        if (edit.source != null && edit.source != current.source) fixed("source")
        if (edit.voucherSent && edit.voucherCode != current.voucherCode) fixed("voucherCode")
        val checkOut = edit.checkOut ?: current.checkOutAt
        stayInterval(current.checkInAt, checkOut)
        val next = current.reviseInHouse(checkOut, note, scope.now)
        val extended = checkOut != current.checkOutAt
        if (!extended && edit.rooms == null) {
            desk.save(next)
            desk.record(
                scope,
                next,
                BookingHistoryAction.UPDATED,
                mapOf(
                    "noteChanged" to (current.note != next.note),
                    "version" to next.version,
                ),
            )
            return
        }
        val rows = bookings.rooms(scope.id, listOf(current.id))
        val pending = rows.filter { it.status == BookingRoomStatus.PENDING }.associateBy { it.id }
        val inHouse = rows.filter { it.status == BookingRoomStatus.IN_HOUSE }
        val checkedOut = rows.filter { it.status == BookingRoomStatus.CHECKED_OUT }
        val requests = pendingRequests(edit.rooms, rows, pending)
        val planned = if (requests.isEmpty()) emptyList() else desk.plan(scope, requests, pending)
        planned.forEach { plan ->
            val room = plan.room ?: return@forEach
            if (inHouse.any { it.roomId == room.roomId }) invalidField("rooms", "The room is in house for this booking")
        }
        val kept = planned.mapNotNull { it.existing?.id }.toSet()
        val dropped = pending.values.filter { it.id !in kept }
        val types = catalog.roomTypes(scope.id).associateBy { it.id }
        val staying =
            inHouse.map { row ->
                PlannedRoom(row, types[row.roomTypeId] ?: error("Room type of an in-house row is gone"), null, row.ratePlan)
            }
        val live = planned + staying
        val assigned = planned.mapNotNull { it.room }
        val inHouseRooms = if (inHouse.isEmpty()) emptyList() else catalog.rooms(scope.id, inHouse.mapNotNull { it.roomId }.toSet())
        checker.lock(scope.id, assigned.map { it.roomId } + inHouseRooms.map { it.roomId }, live.map { it.roomType.id })
        if (checkOut.isAfter(scope.now)) {
            val ahead = StayInterval(maxOf(scope.now, current.checkInAt), checkOut)
            checker.requireAvailable(scope, ahead, assigned, excludeBookingId = current.id)
            if (extended) {
                checker.requireAvailable(
                    scope,
                    StayInterval(current.checkOutAt, checkOut),
                    inHouseRooms,
                    excludeBookingId = current.id,
                    excludeReservationIds = inHouse.mapNotNull { it.reservationId }.toSet(),
                )
            }
            checker.requireTypeCapacity(scope, ahead, live.demand(), excludeBookingId = current.id)
        }
        val repriced = price(scope, current, checkOut, live)
        desk.save(next)
        val saved = repriced.onEach(bookings::updateRoom)
        dropped.forEach { bookings.updateRoom(it.cancelled(scope.now)) }
        // Checked-out rooms keep their price; the voucher still sees the whole stay.
        val charged = saved + checkedOut
        val subtotal = charged.fold(0L) { sum, row -> Math.addExact(sum, row.roomTotal) }
        desk.charge(scope, next, charged, subtotal, dropped.sumOf { it.roomTotal })
        val fees = desk.chargeRoomFees(scope, current, dropped, subtotal, BookingDesk.CANCELLATION_FEE)
        group.finish(scope, current.id)
        // An overdue stay reopens to the new check-out, guest QR included (decision B4).
        if (extended) {
            inHouse.forEach { stays.extend(scope.id, requireNotNull(it.reservationId), checkOut) }
        }
        desk.record(
            scope,
            next,
            BookingHistoryAction.UPDATED,
            mapOf(
                "changes" to
                    if (extended) {
                        mapOf(
                            "checkOut" to mapOf("from" to current.checkOutAt.toString(), "to" to checkOut.toString()),
                        )
                    } else {
                        emptyMap()
                    },
                "noteChanged" to (current.note != next.note),
                "version" to next.version,
                "rooms" to saved.map { it.historyDetail() },
                "removedRooms" to dropped.map { it.id },
                "removedRoomFees" to fees,
            ),
        )
        saved
            .filter { it.status == BookingRoomStatus.PENDING && it.roomId != null && it.roomId != pending[it.id]?.roomId }
            .forEach {
                desk.record(
                    scope,
                    next,
                    BookingHistoryAction.ROOM_ASSIGNED,
                    mapOf("bookingRoomId" to it.id, "roomId" to it.roomId, "previousRoomId" to pending[it.id]?.roomId),
                )
            }
    }

    /**
     * The live rows priced for [checkOut]. A row keeping its type and plan keeps the price of every date already
     * charged: a later check-out quotes only the added part, as PMSs post room revenue per night (contract 02 §2).
     * A PENDING row with a new type or plan, and every row of a shortened stay, is quoted again over the whole stay.
     */
    private fun price(
        scope: BookingScope,
        current: Booking,
        checkOut: Instant,
        live: List<PlannedRoom>,
    ): List<BookingRoom> {
        val shortened = checkOut.isBefore(current.checkOutAt)
        val lengthened = checkOut.isAfter(current.checkOutAt)
        val rows =
            live.map { plan ->
                val row = requireNotNull(plan.existing) { "In-house edits never add rows" }
                Triple(plan, row, !shortened && row.roomTypeId == plan.roomType.id && row.ratePlan == plan.ratePlan)
            }
        val quoted =
            rows
                .filter { (_, _, keeps) -> !keeps || lengthened }
                .map { (plan, row, keeps) -> if (keeps) plan.copy(pricedUntil = pricedUntil(scope, current, row)) else plan }
        // A partial quote is no voucher base: BookingDesk.charge redeems against the whole stay.
        val quote =
            quoted.takeIf { it.isNotEmpty() }?.let {
                val interval = StayInterval(current.checkInAt, checkOut)
                desk
                    .quote(scope, interval, it, current.voucherCode.takeIf { shortened }, current.id)
                    .also { quote -> desk.requireNightlyDeparture(scope, interval, it, quote, checkOut != current.checkOutAt) }
            }
        val prices = quoted.zip(quote?.rooms.orEmpty()).associate { (plan, priced) -> requireNotNull(plan.existing).id to priced }
        return rows.map { (plan, row, keeps) ->
            val priced = prices[row.id]
            when {
                keeps -> {
                    val placed =
                        if (row.status == BookingRoomStatus.PENDING) {
                            row.revised(
                                plan.roomType.id,
                                plan.room?.roomId,
                                row.ratePlan,
                                row.baseAmount,
                                row.roomTotal,
                                row.pricedDates,
                                scope.now,
                            )
                        } else {
                            row
                        }
                    priced?.let { placed.extended(it.baseAmount, it.roomTotal, it.dates, scope.now) } ?: placed
                }

                else -> {
                    val fresh = requireNotNull(priced) { "Pricing skipped a requoted row" }
                    val ratePlan = RatePlan.parse(fresh.ratePlan, "ratePlan")
                    if (row.status == BookingRoomStatus.PENDING) {
                        row.revised(
                            plan.roomType.id,
                            plan.room?.roomId,
                            ratePlan,
                            fresh.baseAmount,
                            fresh.roomTotal,
                            fresh.dates,
                            scope.now,
                        )
                    } else {
                        row.repriced(ratePlan, fresh.baseAmount, fresh.roomTotal, fresh.dates, scope.now)
                    }
                }
            }
        }
    }

    /**
     * The check-out a kept row is priced to. A DAY row whose nights an early departure cut short (B30) is priced only
     * through its last priced date, so extending the stay also prices the nights in between.
     */
    private fun pricedUntil(
        scope: BookingScope,
        current: Booking,
        row: BookingRoom,
    ): Instant = row.unpricedFrom(scope.accommodation.dateOf(current.checkOutAt))?.let(scope.accommodation::startOf) ?: current.checkOutAt

    /**
     * The PENDING part of `rooms`; rows in house or checked out must appear with nothing changed. Absent `rooms` keeps
     * every PENDING row as it is.
     */
    private fun pendingRequests(
        requests: List<RoomRequest>?,
        rows: List<BookingRoom>,
        pending: Map<String, BookingRoom>,
    ): List<RoomRequest> {
        if (requests == null) return pending.values.map { RoomRequest("rooms", it.id, it.roomTypeId, it.roomId, null) }
        val settled = rows.filter { it.status == BookingRoomStatus.IN_HOUSE || it.status == BookingRoomStatus.CHECKED_OUT }
        requests.forEach { request ->
            if (request.bookingRoomId == null) fixed(request.field)
        }
        settled.forEach { row ->
            val request = requests.firstOrNull { it.bookingRoomId == row.id } ?: fixed("rooms", row.id)
            val unchanged =
                request.roomTypeId.sameAs(row.roomTypeId) &&
                    request.roomId.sameAs(row.roomId) &&
                    request.ratePlan.sameAs(row.ratePlan.name)
            if (!unchanged) fixed(request.field, row.id)
        }
        return requests.filter { it.bookingRoomId !in settled.map(BookingRoom::id) }
    }

    private fun String?.sameAs(value: String?) = this?.trim()?.takeIf { it.isNotEmpty() }.let { it == null || it == value }

    private fun fixed(
        field: String,
        bookingRoomId: String? = null,
    ): Nothing =
        conflict(
            "A checked-in booking only extends its check-out, changes PENDING rooms and edits its note",
            "BOOKING_INVALID_STATE",
            mapOf("status" to BookingStatus.CHECKED_IN.name, "field" to field) +
                (bookingRoomId?.let { mapOf("bookingRoomId" to it) } ?: emptyMap()),
        )
}
