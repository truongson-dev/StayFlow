package com.diid.stayflow.authentication.application.query

data class ReadActiveGuestDeviceSessionQuery(
    val sessionId: String,
    val accommodationId: String,
    val reservationId: String,
)
