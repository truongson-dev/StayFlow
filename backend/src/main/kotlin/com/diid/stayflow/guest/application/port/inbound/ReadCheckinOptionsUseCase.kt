package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.result.CheckinOptionsResult

fun interface ReadCheckinOptionsUseCase {
    fun execute(accommodationId: String): CheckinOptionsResult = execute(accommodationId, null, null)

    fun execute(
        accommodationId: String,
        checkInDate: java.time.LocalDate?,
        checkOutDate: java.time.LocalDate?,
    ): CheckinOptionsResult
}
