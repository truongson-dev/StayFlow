package com.diid.stayflow.pricing.adapter.inbound.web.mapper

import com.diid.stayflow.pricing.adapter.inbound.web.request.CreateSeasonRequest
import com.diid.stayflow.pricing.adapter.inbound.web.request.CreateVoucherRequest
import com.diid.stayflow.pricing.adapter.inbound.web.request.QuoteRequest
import com.diid.stayflow.pricing.adapter.inbound.web.request.UpdateRoomTypeRateRequest
import com.diid.stayflow.pricing.adapter.inbound.web.request.UpdateSeasonRequest
import com.diid.stayflow.pricing.adapter.inbound.web.request.UpdateVoucherRequest
import com.diid.stayflow.pricing.adapter.inbound.web.response.PricedDateResponse
import com.diid.stayflow.pricing.adapter.inbound.web.response.PricingPageResponse
import com.diid.stayflow.pricing.adapter.inbound.web.response.RoomQuoteResponse
import com.diid.stayflow.pricing.adapter.inbound.web.response.RoomRateResponse
import com.diid.stayflow.pricing.adapter.inbound.web.response.RoomTypeRateResponse
import com.diid.stayflow.pricing.adapter.inbound.web.response.SeasonResponse
import com.diid.stayflow.pricing.adapter.inbound.web.response.StayQuoteResponse
import com.diid.stayflow.pricing.adapter.inbound.web.response.VoucherResponse
import com.diid.stayflow.pricing.application.command.CreateSeasonCommand
import com.diid.stayflow.pricing.application.command.CreateVoucherCommand
import com.diid.stayflow.pricing.application.command.PricingActor
import com.diid.stayflow.pricing.application.command.UpdateRoomTypeRateCommand
import com.diid.stayflow.pricing.application.command.UpdateSeasonCommand
import com.diid.stayflow.pricing.application.command.UpdateVoucherCommand
import com.diid.stayflow.pricing.application.query.PreviewStayQuoteQuery
import com.diid.stayflow.pricing.application.query.QuoteStayQuery
import com.diid.stayflow.pricing.application.query.StayRoomQuery
import com.diid.stayflow.pricing.application.result.PricingPage
import com.diid.stayflow.pricing.application.result.RoomTypeRateResult
import com.diid.stayflow.pricing.application.result.SeasonResult
import com.diid.stayflow.pricing.application.result.StayQuoteResult
import com.diid.stayflow.pricing.application.result.VoucherResult
import org.springframework.stereotype.Component

@Component
class PricingWebMapper {
    fun rate(
        actor: PricingActor,
        scope: String,
        roomTypeId: String,
        request: UpdateRoomTypeRateRequest,
    ) = UpdateRoomTypeRateCommand(
        actor,
        scope,
        roomTypeId,
        request.priceDay,
        request.priceFirstHour,
        request.priceExtraHour,
        request.priceOvernight,
    )

    fun createSeason(
        actor: PricingActor,
        scope: String,
        request: CreateSeasonRequest,
    ) = CreateSeasonCommand(
        actor,
        scope,
        request.name,
        request.roomTypeId,
        request.fromDate,
        request.toDate,
        request.deltaPct,
        request.isActive ?: true,
    )

    fun updateSeason(
        actor: PricingActor,
        scope: String,
        seasonId: String,
        request: UpdateSeasonRequest,
    ) = UpdateSeasonCommand(
        actor,
        scope,
        seasonId,
        request.name,
        request.roomTypeId,
        request.fromDate,
        request.toDate,
        request.deltaPct,
        request.isActive,
    )

    fun createVoucher(
        actor: PricingActor,
        scope: String,
        request: CreateVoucherRequest,
    ) = CreateVoucherCommand(
        actor,
        scope,
        request.code,
        request.type,
        request.value,
        request.maxDiscount ?: 0,
        request.minSpend ?: 0,
        request.validFrom,
        request.validTo,
        request.quota ?: 0,
        request.isActive ?: true,
    )

    fun updateVoucher(
        actor: PricingActor,
        scope: String,
        voucherId: String,
        request: UpdateVoucherRequest,
    ) = UpdateVoucherCommand(
        actor,
        scope,
        voucherId,
        request.version,
        request.type,
        request.value,
        request.maxDiscount,
        request.minSpend,
        request.validFrom,
        request.validTo,
        request.quota,
        request.isActive,
    )

    fun quote(
        actor: PricingActor,
        scope: String,
        request: QuoteRequest,
    ) = PreviewStayQuoteQuery(
        actor,
        QuoteStayQuery(
            scope,
            request.checkIn,
            request.checkOut,
            request.rooms.map { StayRoomQuery(it.roomTypeId, it.ratePlan) },
            request.voucherCode,
            request.bookingId,
        ),
    )

    fun response(result: RoomTypeRateResult) =
        RoomTypeRateResponse(
            result.roomTypeId,
            result.roomTypeCode,
            result.roomTypeName,
            result.roomTypeActive,
            result.rate?.let { RoomRateResponse(it.priceDay, it.priceFirstHour, it.priceExtraHour, it.priceOvernight, it.updatedAt) },
        )

    fun response(result: SeasonResult) =
        SeasonResponse(
            result.id,
            result.name,
            result.roomTypeId,
            result.fromDate,
            result.toDate,
            result.deltaPct,
            result.isActive,
            result.createdAt,
            result.updatedAt,
        )

    fun response(result: VoucherResult) =
        VoucherResponse(
            result.id,
            result.code,
            result.type,
            result.value,
            result.maxDiscount,
            result.minSpend,
            result.validFrom,
            result.validTo,
            result.quota,
            result.usedCount,
            result.isActive,
            result.version,
            result.createdAt,
            result.updatedAt,
        )

    fun response(result: StayQuoteResult) =
        StayQuoteResponse(
            result.rooms.map {
                RoomQuoteResponse(
                    it.roomTypeId,
                    it.ratePlan,
                    it.nights,
                    it.hours,
                    it.baseAmount,
                    it.seasonPct,
                    it.roomTotal,
                    it.dates.map { date -> PricedDateResponse(date.date, date.seasonPct, date.amount) },
                )
            },
            result.nights,
            result.hours,
            result.subtotal,
            result.discount,
            result.total,
            result.voucherCode,
            result.vatPercent,
            result.vat,
            result.totalWithVat,
        )

    fun <T, R> page(
        page: PricingPage<T>,
        map: (T) -> R,
    ) = PricingPageResponse(page.items.map(map), page.page, page.size, page.hasNext)
}
