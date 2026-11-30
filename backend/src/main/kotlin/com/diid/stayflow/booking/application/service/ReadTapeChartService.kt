package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadTapeChartUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.ReservationHistoryReader
import com.diid.stayflow.booking.application.port.outbound.ReservationOccupants
import com.diid.stayflow.booking.application.port.outbound.ReservationTimelineWindow
import com.diid.stayflow.booking.application.query.TapeChartQuery
import com.diid.stayflow.booking.application.result.ReservationHistoryCoverageResult
import com.diid.stayflow.booking.application.result.TapeChartOutOfOrderResult
import com.diid.stayflow.booking.application.result.TapeChartReservationSegmentResult
import com.diid.stayflow.booking.application.result.TapeChartResult
import com.diid.stayflow.booking.application.result.TapeChartRoomResult
import com.diid.stayflow.booking.application.result.TapeChartSegmentResult
import com.diid.stayflow.booking.domain.exception.invalidField
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingAttentionClaim
import com.diid.stayflow.booking.domain.model.BookingAttentionStates
import com.diid.stayflow.booking.domain.model.BookingRoom
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.model.RoomMove
import com.diid.stayflow.booking.domain.model.RoomStaySpan
import com.diid.stayflow.booking.domain.model.roomSpans
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import java.time.Instant
import java.time.temporal.ChronoUnit

/**
 * `GET /tape-chart`: one lane per room with the booking rows whose stay overlaps the inclusive dates `[from, to]`
 * (HOLD, CONFIRMED, CHECKED_IN, CHECKED_OUT; cancelled rows are left out); rows without a room go to `unassigned`.
 * B77: each bar is that row's own stay ([roomSpans]): its actual check-in/out when it has one, else the booking's
 * times, split at each room move (the room left ends at the move with `roomStatus` CHECKED_OUT, the next room starts
 * there), so a group's rooms that arrived or left apart show their own nights.
 * C01: each bar is named by the room's own stay ([com.diid.stayflow.booking.domain.model.StayName]): its primary occupant,
 * else the booker while nobody is registered in the room; a purged name reads `guestNameSource` ANONYMISED, never another
 * person's name. Checked-out and same-day stays stay listed: the client draws them muted and folds a day's short stays.
 * R5-20: each lane carries the room's out-of-order periods in the window (property MAINTENANCE), drawn as a block.
 * R6-web-03: a guest still in house past the check-out ([com.diid.stayflow.booking.domain.model.Booking.overdue]) keeps the
 * room until now, so its current room's bar stays in any window that starts before now, as OPERA's room rack keeps a due
 * out on the rack until it is checked out; `checkIn`/`checkOut` remain the stay's own instants and the client reads the
 * overdue part from them.
 */
class ReadTapeChartService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val catalog: BookingRoomCatalog,
    private val views: BookingViews,
    private val history: ReservationHistoryReader,
    private val occupants: ReservationOccupants,
) : ReadTapeChartUseCase {
    override fun execute(query: TapeChartQuery): TapeChartResult =
        bookingOperation {
            val scope = access.require(query.accommodationId, BookingPermission.BOOKING_READ)
            val from = query.from ?: scope.accommodation.today(scope.now)
            val to = query.to ?: from.plusDays(DEFAULT_DAYS - 1)
            if (to.isBefore(from)) invalidField("to", "to must not be before from")
            if (ChronoUnit.DAYS.between(from, to) >= MAX_DAYS) invalidField("to", "The tape chart spans at most $MAX_DAYS days")
            val windowFrom = scope.accommodation.startOf(from)
            val windowTo = scope.accommodation.startOf(to.plusDays(1))
            work.execute {
                val shown =
                    bookings.overlapping(scope.id, windowFrom, windowTo, SHOWN, scope.now)
                val byId = shown.associateBy { it.id }
                val moves = bookings.roomMoves(scope.id, byId.keys)
                val rows = bookings.rooms(scope.id, byId.keys).filter { it.status.charged }
                val names = views.stayNames(scope, shown, rows)
                val actual =
                    history
                        .bookedWindows(scope.id, rows.map { it.id }.toSet(), windowFrom, windowTo, scope.now)
                        .groupBy { it.reservationId }
                val segments =
                    rows
                        .flatMap { row ->
                            val booking = byId.getValue(row.bookingId)
                            bookedSpans(row, booking, moves, actual[row.id].orEmpty())
                                .filter {
                                    val overdue =
                                        row.status == BookingRoomStatus.IN_HOUSE && !it.movedOut && booking.overdue(scope.now)
                                    val end = if (overdue) maxOf(it.to, scope.now) else it.to
                                    it.from.isBefore(windowTo) && end.isAfter(windowFrom)
                                }.map { span ->
                                    val name = names.getValue(row.id)
                                    val businessStates =
                                        if (span.movedOut) {
                                            emptyList()
                                        } else {
                                            BookingAttentionStates
                                                .of(
                                                    BookingAttentionClaim(
                                                        row.id,
                                                        span.roomId,
                                                        span.from,
                                                        span.to,
                                                        row.status == BookingRoomStatus.IN_HOUSE,
                                                    ),
                                                    scope.accommodation,
                                                    scope.now,
                                                )?.let { listOf(it.name) }
                                                .orEmpty()
                                        }
                                    span.roomId to
                                        TapeChartSegmentResult(
                                            booking.id,
                                            row.id,
                                            booking.code,
                                            name.name,
                                            span.roomTypeId,
                                            span.from,
                                            span.to,
                                            booking.status.name,
                                            if (span.movedOut) BookingRoomStatus.CHECKED_OUT.name else row.status.name,
                                            name.source.name,
                                            businessStates,
                                        )
                                }
                        }.sortedWith(compareBy({ it.second.checkIn }, { it.second.code }))
                val lanes = segments.filter { it.first != null }.groupBy({ it.first!! }, { it.second })
                val states = views.businessStates(scope, null)
                val nativeSegments = nativeSegments(scope, windowFrom, windowTo)
                val outOfOrder =
                    catalog
                        .outOfOrder(scope.id, windowFrom, windowTo)
                        .groupBy({ it.roomId }, { TapeChartOutOfOrderResult(it.from, it.to) })
                val rooms =
                    catalog.rooms(scope.id, null).sortedBy { it.roomCode }.map { room ->
                        TapeChartRoomResult(
                            room.roomId,
                            room.roomCode,
                            room.roomTypeId,
                            room.statusCode,
                            room.isActive,
                            states[room.roomId].orEmpty().map { it.name },
                            lanes[room.roomId].orEmpty(),
                            outOfOrder[room.roomId].orEmpty(),
                            nativeSegments[room.roomId].orEmpty(),
                        )
                    }
                val coverage = history.coverageBetween(scope.id, windowFrom, windowTo)
                TapeChartResult(
                    from,
                    to,
                    rooms,
                    segments.filter { it.first == null }.map { it.second },
                    ReservationHistoryCoverageResult(coverage.complete, coverage.knownFrom),
                )
            }
        }

    /** Keep verified legacy room moves before coverage starts; actual admitted snapshots own every later span. */
    private fun bookedSpans(
        row: BookingRoom,
        booking: Booking,
        moves: List<RoomMove>,
        actual: List<ReservationTimelineWindow>,
    ): List<RoomStaySpan> {
        val legacy = row.roomSpans(booking, moves)
        if (actual.isEmpty()) return legacy
        val firstKnown = actual.minBy { it.from }
        val knownFrom = actual.minOf { it.historyKnownFrom ?: it.from }
        val prefix =
            legacy.mapNotNull { span ->
                // The legacy rack kept its final occupied room beyond a planned deadline until actual checkout.
                // Its pre-coverage room comes from the first snapshot, never a later canonical move's current room.
                val legacyEnd = if (span.movedOut) span.to else maxOf(span.to, knownFrom)
                val end = minOf(legacyEnd, knownFrom)
                if (!end.isAfter(span.from)) {
                    null
                } else {
                    span.copy(
                        roomId = if (span.movedOut) span.roomId else firstKnown.roomId,
                        roomTypeId = if (span.movedOut) span.roomTypeId else firstKnown.roomTypeId,
                        to = end,
                        movedOut = true,
                    )
                }
            }
        val spans = prefix + actual.map { RoomStaySpan(it.roomId, it.roomTypeId, it.from, it.until, it.movedOut) }
        return spans.fold(mutableListOf<RoomStaySpan>()) { merged, span ->
            val previous = merged.lastOrNull()
            if (previous != null && previous.roomId == span.roomId && previous.roomTypeId == span.roomTypeId && previous.to == span.from) {
                merged[merged.lastIndex] = previous.copy(to = span.to, movedOut = span.movedOut)
            } else {
                merged += span
            }
            merged
        }
    }

    /** One history window read and bounded Guest batches, never a management-detail read per room or stay. */
    private fun nativeSegments(
        scope: BookingScope,
        from: Instant,
        until: Instant,
    ): Map<String, List<TapeChartReservationSegmentResult>> {
        val windows = history.windows(scope.id, from, until, scope.now)
        if (windows.isEmpty()) return emptyMap()
        val canOpenStay = access.allows(scope, "reservation.reservation.read")
        val canReadNames = canOpenStay && access.seesIdentityNames(scope)
        val people =
            if (canReadNames) {
                windows
                    .map { it.reservationId }
                    .distinct()
                    .chunked(GUEST_BATCH_SIZE)
                    .flatMap { occupants.read(scope.id, it.toSet(), includeNames = true) }
                    .groupBy { it.reservationId }
            } else {
                emptyMap()
            }
        return windows.groupBy { it.roomId }.mapValues { (_, spans) ->
            spans.sortedWith(compareBy({ it.from }, { it.reservationId })).map { span ->
                val registered = people[span.reservationId].orEmpty()
                val primary = registered.firstOrNull { it.isPrimary } ?: registered.firstOrNull()
                val name = primary?.fullName?.trim()?.takeIf { it.isNotEmpty() }
                val source =
                    when {
                        name != null -> "OCCUPANT"
                        canReadNames && primary != null -> "ANONYMISED"
                        else -> "NONE"
                    }
                TapeChartReservationSegmentResult(
                    span.reservationId.takeIf { canOpenStay },
                    span.code.takeIf { canOpenStay },
                    name,
                    source,
                    span.roomTypeId,
                    span.from,
                    span.until,
                    span.status.name,
                    if (span.movedOut) BookingRoomStatus.CHECKED_OUT.name else span.status.name,
                    span.overdue,
                    span.historyComplete,
                )
            }
        }
    }

    private companion object {
        const val GUEST_BATCH_SIZE = 500
        const val DEFAULT_DAYS = 14L
        const val MAX_DAYS = 62L
        val SHOWN = setOf(BookingStatus.HOLD, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN, BookingStatus.CHECKED_OUT)
    }
}
