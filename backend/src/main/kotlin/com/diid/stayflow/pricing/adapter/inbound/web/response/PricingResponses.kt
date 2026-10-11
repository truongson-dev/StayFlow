package com.diid.stayflow.pricing.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant
import java.time.LocalDate

data class PricingPageResponse<T>(
    val items: List<T>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)

data class PricingItemsResponse<T>(
    val items: List<T>,
)

data class RoomRateResponse(
    val priceDay: Long,
    val priceFirstHour: Long,
    val priceExtraHour: Long,
    val priceOvernight: Long,
    val updatedAt: Instant,
)

data class RoomTypeRateResponse(
    val roomTypeId: String,
    val roomTypeCode: String,
    val roomTypeName: String,
    val roomTypeActive: Boolean,
    val rate: RoomRateResponse?,
)

data class SeasonResponse(
    val id: String,
    val name: String,
    val roomTypeId: String?,
    val fromDate: LocalDate,
    val toDate: LocalDate,
    val deltaPct: Int,
    val isActive: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
)

data class VoucherResponse(
    val id: String,
    val code: String,
    val type: String,
    val value: Long,
    val maxDiscount: Long,
    val minSpend: Long,
    val validFrom: Instant?,
    val validTo: Instant?,
    val quota: Int,
    val usedCount: Int,
    val isActive: Boolean,
    val version: Long,
    val createdAt: Instant,
    val updatedAt: Instant,
)

data class PricedDateResponse(
    val date: LocalDate,
    val seasonPct: Int,
    val amount: Long,
)

data class RoomQuoteResponse(
    val roomTypeId: String,
    val ratePlan: String,
    val nights: Long,
    val hours: Long,
    val baseAmount: Long,
    val seasonPct: Int,
    val roomTotal: Long,
    val dates: List<PricedDateResponse>,
)

/** Amounts are before VAT apart from [totalWithVat]. */
data class StayQuoteResponse(
    val rooms: List<RoomQuoteResponse>,
    val nights: Long,
    val hours: Long,
    val subtotal: Long,
    val discount: Long,
    val total: Long,
    val voucherCode: String?,
    val vatPercent: Int,
    val vat: Long,
    val totalWithVat: Long,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class PricingFailureResponse(
    val code: String,
    val message: String?,
    val params: Map<String, Any>? = null,
)
