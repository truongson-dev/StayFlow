package com.diid.stayflow.booking.application.port.outbound

fun interface CheckoutChatChannels {
    fun ensure(
        channelId: String,
        accommodationId: String,
        reservationId: String,
    ): String
}

data class CheckoutChatStaff(
    val id: String,
    val name: String,
    val active: Boolean,
)

fun interface CheckoutChatStaffDirectory {
    fun read(
        accommodationId: String,
        staffId: String,
    ): CheckoutChatStaff?
}
