package com.diid.stayflow.booking.application.result

data class CheckoutReceptionistResult(
    val id: String,
    val name: String,
)

data class CheckoutChatResult(
    val channelId: String,
    val receptionist: CheckoutReceptionistResult,
    val readOnly: Boolean,
)

data class CheckoutCommunicationContextResult(
    val accommodationId: String,
    val reservationId: String,
    val receptionistStaffId: String,
    val readOnly: Boolean,
)
