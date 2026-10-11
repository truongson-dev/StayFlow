package com.diid.stayflow.authentication.application.command

data class AdoptGuestDeviceSessionCommand(
    val accessToken: String,
    val origin: String,
    val previousDeviceToken: String?,
)

data class GuestDeviceSessionCommand(
    val deviceToken: String?,
    val origin: String,
)
