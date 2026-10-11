package com.diid.stayflow.booking.domain.model

import java.time.Instant

/** A durable observation; sequence resolves multiple writes at the same application-clock instant. */
data class ReservationStayObservation(
    val sequence: Long,
    val effectiveAt: Instant,
    val baseline: Boolean,
    val deleted: Boolean,
    val code: String?,
    val roomId: String?,
    val roomTypeId: String?,
    val checkedInAt: Instant?,
    val expiresAt: Instant,
    val checkedOutAt: Instant?,
    val finalizedAt: Instant?,
    val status: BookingRoomStatus,
)

data class ReservationRoomTimelineSpan(
    val code: String,
    val roomId: String,
    val roomTypeId: String,
    val status: BookingRoomStatus,
    val from: Instant,
    val until: Instant,
    val movedOut: Boolean,
    val overdue: Boolean,
    val historyComplete: Boolean,
)

/** Room changes split occupancy, while deadline changes preserve a single span in the same physical room. */
fun reservationTimeline(
    observations: List<ReservationStayObservation>,
    now: Instant,
): List<ReservationRoomTimelineSpan> {
    val ordered =
        observations
            .sortedWith(
                compareBy({ it.effectiveAt }, { it.sequence }),
            ).groupBy { it.effectiveAt }
            .values
            .map { it.last() }
    val result = mutableListOf<ReservationRoomTimelineSpan>()
    var current: ReservationStayObservation? = null
    var start: Instant? = null
    var known = true
    val latest = ordered.lastOrNull() ?: return emptyList()
    val overall =
        if (latest.status == BookingRoomStatus.IN_HOUSE && !latest.deleted && latest.finalizedAt == null &&
            latest.checkedOutAt == null
        ) {
            BookingRoomStatus.IN_HOUSE
        } else {
            BookingRoomStatus.CHECKED_OUT
        }

    fun append(
        end: Instant,
        movedOut: Boolean,
        overdue: Boolean,
    ) {
        val row = current ?: return
        val from = start ?: return
        if (end.isAfter(from) || (overdue && now.isAfter(from))) {
            result +=
                ReservationRoomTimelineSpan(
                    requireNotNull(row.code),
                    requireNotNull(row.roomId),
                    requireNotNull(row.roomTypeId),
                    overall,
                    from,
                    end,
                    movedOut,
                    overdue,
                    known,
                )
        }
    }
    ordered.forEach { row ->
        if (row.baseline) known = false
        val admitted = row.checkedInAt != null && row.code != null && row.roomId != null && row.roomTypeId != null
        val active =
            admitted && row.status == BookingRoomStatus.IN_HOUSE && !row.deleted && row.finalizedAt == null && row.checkedOutAt == null
        val previous = current
        if (!active) {
            if (previous != null) {
                append(row.checkedOutAt ?: row.finalizedAt ?: row.effectiveAt, movedOut = false, overdue = false)
                current = null
                start = null
            }
        } else if (previous == null) {
            current = row
            start = maxOf(requireNotNull(row.checkedInAt), row.effectiveAt)
        } else if (previous.roomId != row.roomId || previous.roomTypeId != row.roomTypeId) {
            append(row.effectiveAt, movedOut = true, overdue = false)
            current = row
            start = row.effectiveAt
        } else {
            current = row
        }
    }
    current?.let { row -> append(row.expiresAt, movedOut = false, overdue = !row.expiresAt.isAfter(now)) }
    return result
}
