package com.diid.stayflow.guest.application.port.outbound

data class GuestRoomType(
    val id: String,
    val name: String,
    val maxAdult: Int,
    val maxChildren: Int,
)

/** Active room types only, scoped to the hotel; no inventory or pricing exposed. */
fun interface GuestRoomTypes {
    fun list(accommodationId: String): List<GuestRoomType>
}
