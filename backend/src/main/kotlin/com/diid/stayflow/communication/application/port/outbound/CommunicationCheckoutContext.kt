package com.diid.stayflow.communication.application.port.outbound

data class CheckoutChannelContext(
    val accommodationId: String,
    val reservationId: String,
    val receptionistStaffId: String,
    val readOnly: Boolean,
)

fun interface CommunicationCheckoutContext {
    fun read(
        channelId: String,
        accommodationId: String,
    ): CheckoutChannelContext?
}
