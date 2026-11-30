package com.diid.stayflow.guest.application.result

import java.time.LocalDate

data class CheckinRoomTypeResult(
    val id: String,
    val name: String,
    val maxAdult: Int,
    val maxChildren: Int,
    val availableCount: Int? = null,
)

data class CheckinOptionsResult(
    /** The hotel the link declares to, named on the declaration header. */
    val accommodationName: String,
    val today: LocalDate,
    val maxCheckInDate: LocalDate,
    val roomTypes: List<CheckinRoomTypeResult>,
    /** A group of two or more guests chooses how it pays; never at a hotel whose money lives in an external PMS. */
    val asksGroupPayment: Boolean,
)
