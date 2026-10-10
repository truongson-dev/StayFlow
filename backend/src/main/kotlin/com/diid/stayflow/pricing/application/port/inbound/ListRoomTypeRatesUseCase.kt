package com.diid.stayflow.pricing.application.port.inbound

import com.diid.stayflow.pricing.application.query.ListRoomTypeRatesQuery
import com.diid.stayflow.pricing.application.result.RoomTypeRateResult

fun interface ListRoomTypeRatesUseCase {
    fun execute(query: ListRoomTypeRatesQuery): List<RoomTypeRateResult>
}
