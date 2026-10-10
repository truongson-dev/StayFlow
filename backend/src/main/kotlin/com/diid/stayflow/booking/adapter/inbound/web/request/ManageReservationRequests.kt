package com.diid.stayflow.booking.adapter.inbound.web.request

import com.fasterxml.jackson.databind.annotation.JsonDeserialize
import java.time.Instant

@JsonDeserialize(using = ExtendManagedReservationRequestDeserializer::class)
data class ExtendManagedReservationRequest(
    val checkOut: Instant,
)

@JsonDeserialize(using = MoveManagedReservationRequestDeserializer::class)
data class MoveManagedReservationRequest(
    val roomId: String,
    val reason: String,
    val rerate: Boolean = false,
)
