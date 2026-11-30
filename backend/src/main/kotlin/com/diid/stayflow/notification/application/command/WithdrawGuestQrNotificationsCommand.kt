package com.diid.stayflow.notification.application.command

/** The desk reversed the check-in of stay [reservationId]: its guest QR hand-over is no longer due. */
data class WithdrawGuestQrNotificationsCommand(
    val accommodationId: String,
    val reservationId: String,
)
