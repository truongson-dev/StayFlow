package com.diid.stayflow.communication.application.command

data class EnsureCheckoutChannelCommand(
    val channelId: String,
    val accommodationId: String,
    val reservationId: String,
    val name: String,
)
