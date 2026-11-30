package com.diid.stayflow.inventory.application.query

/** Only explicit member stays and their unscoped commercial roots belong to the account being closed. */
data class ServiceAccountReadinessQuery(
    val accommodationId: String,
    val reservationIds: Set<String>,
    val bookingIds: Set<String>,
)
