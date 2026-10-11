package com.diid.stayflow.billing.application.command

data class ReservationChargeCommand(
    val accommodationId: String,
    val reservationId: String,
    val type: String,
    val description: String,
    val amount: Long,
    val actor: BillingActorReference,
    val refType: String = "RESERVATION",
)
