package com.diid.stayflow.pricing.adapter.inbound.web.request

import com.diid.stayflow.pricing.application.command.PricingChange
import com.fasterxml.jackson.databind.annotation.JsonDeserialize
import java.time.Instant
import java.time.LocalDate

@JsonDeserialize(using = UpdateRoomTypeRateRequestDeserializer::class)
data class UpdateRoomTypeRateRequest(
    val priceDay: Long,
    val priceFirstHour: Long,
    val priceExtraHour: Long,
    val priceOvernight: Long,
)

@JsonDeserialize(using = CreateSeasonRequestDeserializer::class)
data class CreateSeasonRequest(
    val name: String,
    val roomTypeId: String?,
    val fromDate: LocalDate,
    val toDate: LocalDate,
    val deltaPct: Int,
    val isActive: Boolean?,
)

/** Absent fields keep their value; `roomTypeId: null` widens the season to every room type. */
@JsonDeserialize(using = UpdateSeasonRequestDeserializer::class)
data class UpdateSeasonRequest(
    val name: String?,
    val roomTypeId: PricingChange<String?>?,
    val fromDate: LocalDate?,
    val toDate: LocalDate?,
    val deltaPct: Int?,
    val isActive: Boolean?,
)

@JsonDeserialize(using = CreateVoucherRequestDeserializer::class)
data class CreateVoucherRequest(
    val code: String?,
    val type: String,
    val value: Long,
    val maxDiscount: Long?,
    val minSpend: Long?,
    val validFrom: Instant?,
    val validTo: Instant?,
    val quota: Int?,
    val isActive: Boolean?,
)

/** [version] guards the edit; the code never changes. `validFrom` / `validTo` accept null to clear. */
@JsonDeserialize(using = UpdateVoucherRequestDeserializer::class)
data class UpdateVoucherRequest(
    val version: Long,
    val type: String?,
    val value: Long?,
    val maxDiscount: Long?,
    val minSpend: Long?,
    val validFrom: PricingChange<Instant?>?,
    val validTo: PricingChange<Instant?>?,
    val quota: Int?,
    val isActive: Boolean?,
)

data class QuoteRoomRequest(
    val roomTypeId: String,
    val ratePlan: String?,
)

@JsonDeserialize(using = QuoteRequestDeserializer::class)
data class QuoteRequest(
    val checkIn: Instant,
    val checkOut: Instant,
    val rooms: List<QuoteRoomRequest>,
    val voucherCode: String?,
    val bookingId: String?,
)
