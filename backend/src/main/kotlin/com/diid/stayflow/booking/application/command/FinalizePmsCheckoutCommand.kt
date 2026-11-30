package com.diid.stayflow.booking.application.command

data class FinalizePmsCheckoutCommand(
    val accommodationId: String,
    val roomId: String,
)
