package com.diid.stayflow.pricing.adapter.inbound.web

import com.diid.stayflow.pricing.adapter.inbound.web.mapper.PricingWebMapper
import com.diid.stayflow.pricing.adapter.inbound.web.request.CreateSeasonRequest
import com.diid.stayflow.pricing.adapter.inbound.web.request.CreateVoucherRequest
import com.diid.stayflow.pricing.adapter.inbound.web.request.QuoteRequest
import com.diid.stayflow.pricing.adapter.inbound.web.request.UpdateRoomTypeRateRequest
import com.diid.stayflow.pricing.adapter.inbound.web.request.UpdateSeasonRequest
import com.diid.stayflow.pricing.adapter.inbound.web.request.UpdateVoucherRequest
import com.diid.stayflow.pricing.adapter.inbound.web.response.PricingItemsResponse
import com.diid.stayflow.pricing.adapter.inbound.web.response.PricingPageResponse
import com.diid.stayflow.pricing.adapter.inbound.web.response.RoomTypeRateResponse
import com.diid.stayflow.pricing.adapter.inbound.web.response.SeasonResponse
import com.diid.stayflow.pricing.adapter.inbound.web.response.StayQuoteResponse
import com.diid.stayflow.pricing.adapter.inbound.web.response.VoucherResponse
import com.diid.stayflow.pricing.application.command.DeleteSeasonCommand
import com.diid.stayflow.pricing.application.port.inbound.CreateSeasonUseCase
import com.diid.stayflow.pricing.application.port.inbound.CreateVoucherUseCase
import com.diid.stayflow.pricing.application.port.inbound.DeleteSeasonUseCase
import com.diid.stayflow.pricing.application.port.inbound.ListRoomTypeRatesUseCase
import com.diid.stayflow.pricing.application.port.inbound.ListSeasonsUseCase
import com.diid.stayflow.pricing.application.port.inbound.ListVouchersUseCase
import com.diid.stayflow.pricing.application.port.inbound.PreviewStayQuoteUseCase
import com.diid.stayflow.pricing.application.port.inbound.UpdateRoomTypeRateUseCase
import com.diid.stayflow.pricing.application.port.inbound.UpdateSeasonUseCase
import com.diid.stayflow.pricing.application.port.inbound.UpdateVoucherUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingIdentity
import com.diid.stayflow.pricing.application.query.ListRoomTypeRatesQuery
import com.diid.stayflow.pricing.application.query.ListSeasonsQuery
import com.diid.stayflow.pricing.application.query.ListVouchersQuery
import com.diid.stayflow.pricing.application.query.PricingPageQuery
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/pricing/accommodations/{accommodationId}")
class PricingController(
    private val identity: PricingIdentity,
    private val mapper: PricingWebMapper,
    private val listRates: ListRoomTypeRatesUseCase,
    private val updateRate: UpdateRoomTypeRateUseCase,
    private val listSeasons: ListSeasonsUseCase,
    private val createSeason: CreateSeasonUseCase,
    private val updateSeason: UpdateSeasonUseCase,
    private val deleteSeason: DeleteSeasonUseCase,
    private val listVouchers: ListVouchersUseCase,
    private val createVoucher: CreateVoucherUseCase,
    private val updateVoucher: UpdateVoucherUseCase,
    private val preview: PreviewStayQuoteUseCase,
) {
    @GetMapping("/room-type-rates")
    fun rates(
        @PathVariable accommodationId: String,
    ): PricingItemsResponse<RoomTypeRateResponse> =
        PricingItemsResponse(listRates.execute(ListRoomTypeRatesQuery(identity.current(), accommodationId)).map(mapper::response))

    @PutMapping("/room-type-rates/{roomTypeId}")
    fun rate(
        @PathVariable accommodationId: String,
        @PathVariable roomTypeId: String,
        @RequestBody request: UpdateRoomTypeRateRequest,
    ): RoomTypeRateResponse = mapper.response(updateRate.execute(mapper.rate(identity.current(), accommodationId, roomTypeId, request)))

    @GetMapping("/seasons")
    fun seasons(
        @PathVariable accommodationId: String,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
        @RequestParam(required = false) active: Boolean?,
    ): PricingPageResponse<SeasonResponse> =
        mapper.page(
            listSeasons.execute(ListSeasonsQuery(identity.current(), accommodationId, active, PricingPageQuery(page, size))),
            mapper::response,
        )

    @PostMapping("/seasons")
    @ResponseStatus(HttpStatus.CREATED)
    fun createSeason(
        @PathVariable accommodationId: String,
        @RequestBody request: CreateSeasonRequest,
    ): SeasonResponse = mapper.response(createSeason.execute(mapper.createSeason(identity.current(), accommodationId, request)))

    @PatchMapping("/seasons/{seasonId}")
    fun updateSeason(
        @PathVariable accommodationId: String,
        @PathVariable seasonId: String,
        @RequestBody request: UpdateSeasonRequest,
    ): SeasonResponse = mapper.response(updateSeason.execute(mapper.updateSeason(identity.current(), accommodationId, seasonId, request)))

    @DeleteMapping("/seasons/{seasonId}")
    fun deleteSeason(
        @PathVariable accommodationId: String,
        @PathVariable seasonId: String,
    ): SeasonResponse = mapper.response(deleteSeason.execute(DeleteSeasonCommand(identity.current(), accommodationId, seasonId)))

    @GetMapping("/vouchers")
    fun vouchers(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) q: String?,
        @RequestParam(required = false) active: Boolean?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ): PricingPageResponse<VoucherResponse> =
        mapper.page(
            listVouchers.execute(ListVouchersQuery(identity.current(), accommodationId, q, active, PricingPageQuery(page, size))),
            mapper::response,
        )

    @PostMapping("/vouchers")
    @ResponseStatus(HttpStatus.CREATED)
    fun createVoucher(
        @PathVariable accommodationId: String,
        @RequestBody request: CreateVoucherRequest,
    ): VoucherResponse = mapper.response(createVoucher.execute(mapper.createVoucher(identity.current(), accommodationId, request)))

    @PatchMapping("/vouchers/{voucherId}")
    fun updateVoucher(
        @PathVariable accommodationId: String,
        @PathVariable voucherId: String,
        @RequestBody request: UpdateVoucherRequest,
    ): VoucherResponse =
        mapper.response(updateVoucher.execute(mapper.updateVoucher(identity.current(), accommodationId, voucherId, request)))

    @PostMapping("/quotes")
    fun quote(
        @PathVariable accommodationId: String,
        @RequestBody request: QuoteRequest,
    ): StayQuoteResponse = mapper.response(preview.execute(mapper.quote(identity.current(), accommodationId, request)))
}
