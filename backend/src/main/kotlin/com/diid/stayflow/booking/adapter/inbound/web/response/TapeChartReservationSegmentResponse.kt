package com.diid.stayflow.booking.adapter.inbound.web.response

import java.time.Instant

/** Reservation links are withheld without Reservation read; personal names additionally need identity read. */
data class TapeChartReservationSegmentResponse(
    val reservationId: String?,
    val code: String?,
    val guestName: String?,
    val guestNameSource: String,
    val roomTypeId: String,
    val checkIn: Instant,
    val checkOut: Instant,
    val status: String,
    val roomStatus: String,
    val overdue: Boolean,
    val historyComplete: Boolean,
)

/** Unknown pre-migration room history is not silently presented as a verified vacant room. */
data class TapeChartReservationHistoryResponse(
    val complete: Boolean,
    val knownFrom: Instant?,
)
