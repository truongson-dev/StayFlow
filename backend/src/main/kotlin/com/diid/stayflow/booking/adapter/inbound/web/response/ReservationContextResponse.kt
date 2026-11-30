package com.diid.stayflow.booking.adapter.inbound.web.response

import com.diid.stayflow.booking.application.result.ReservationContextResult

data class ReservationContextResponse(
    val nativePms: Boolean,
    val timeZone: String,
    val arrivalRoomStatuses: List<String>,
    val arrivalRatePlans: List<String>,
)

internal fun ReservationContextResult.contextResponse() =
    ReservationContextResponse(nativePms, timeZone, arrivalRoomStatuses, arrivalRatePlans)
