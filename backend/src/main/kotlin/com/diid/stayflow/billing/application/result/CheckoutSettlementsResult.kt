package com.diid.stayflow.billing.application.result

data class CheckoutSettlementsResult(
    val reservations: Map<String, ReservationSettlementCheckResult>,
    val bookingBalances: Map<String, Long>,
)
