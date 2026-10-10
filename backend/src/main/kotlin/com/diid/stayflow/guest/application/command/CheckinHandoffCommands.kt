package com.diid.stayflow.guest.application.command

data class SendCheckinHandoffCommand(
    val accommodationId: String,
    val code: String?,
)

data class SubscribeCheckinHandoffsCommand(
    val accommodationId: String,
    val token: String,
)
