package com.diid.stayflow.booking.adapter.inbound.web.request

import com.diid.stayflow.booking.application.command.CheckInPersonInput
import com.fasterxml.jackson.databind.annotation.JsonDeserialize
import java.time.Instant

@JsonDeserialize(using = ReceiveReservationRequestDeserializer::class)
data class ReceiveReservationRequest(
    val roomId: String,
    val checkOut: Instant,
    val ratePlan: String?,
    val people: List<CheckInPersonInput>,
    val checkinGroupCode: String?,
    val sharedFolioId: String?,
    val applyEarlySurcharge: Boolean? = null,
)
