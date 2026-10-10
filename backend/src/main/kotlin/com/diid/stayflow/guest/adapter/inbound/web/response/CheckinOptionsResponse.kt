package com.diid.stayflow.guest.adapter.inbound.web.response

import java.time.LocalDate

data class CheckinRoomTypeResponse(
    val id: String,
    val name: String,
    val maxAdult: Int,
    val maxChildren: Int,
    val availableCount: Int? = null,
)

data class CheckinOptionsResponse(
    val accommodationName: String,
    val today: LocalDate,
    val maxCheckInDate: LocalDate,
    val roomTypes: List<CheckinRoomTypeResponse>,
    val asksGroupPayment: Boolean,
)
