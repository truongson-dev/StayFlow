package com.diid.stayflow.billing.application.command

data class ReplaceReservationCheckoutExtrasCommand(
    val accommodationId: String,
    val reservationId: String,
    val extras: List<CheckoutExtraLine>,
    val actor: BillingActorReference,
)
