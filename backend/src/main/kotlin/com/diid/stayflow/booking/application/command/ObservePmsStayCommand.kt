package com.diid.stayflow.booking.application.command

data class PmsStayIdentity(
    val accountId: String,
    val bookingId: String,
    val roomStayId: String,
)

data class ObservePmsStayCommand(
    val accommodationId: String,
    val roomId: String,
    val occupied: Boolean,
    val dirty: Boolean,
    val identity: PmsStayIdentity?,
)
