package com.diid.stayflow.pricing.application.service

import com.diid.stayflow.pricing.application.port.outbound.PricingPolicies
import com.diid.stayflow.pricing.application.port.outbound.PricingProperties
import com.diid.stayflow.pricing.application.port.outbound.PricingVatRates
import com.diid.stayflow.pricing.application.query.QuoteStayQuery
import com.diid.stayflow.pricing.domain.exception.missing
import com.diid.stayflow.pricing.domain.model.EarlyHoursPrice
import com.diid.stayflow.pricing.domain.model.HourLatePrices
import com.diid.stayflow.pricing.domain.model.RatePlan
import com.diid.stayflow.pricing.domain.model.StayQuote
import com.diid.stayflow.pricing.domain.model.StayRoom
import com.diid.stayflow.pricing.domain.model.Voucher
import com.diid.stayflow.pricing.domain.model.VoucherRedemption
import com.diid.stayflow.pricing.domain.port.outbound.RoomTypeRateRepository
import com.diid.stayflow.pricing.domain.port.outbound.SeasonalPriceRuleRepository
import com.diid.stayflow.pricing.domain.port.outbound.VoucherRepository
import com.diid.stayflow.pricing.domain.service.StayPricing
import com.diid.stayflow.pricing.domain.service.StayWindow
import java.time.Clock
import java.time.Duration
import java.time.Instant

/**
 * Loads rates, seasons, the `stay.overnight` window and the voucher for the pure [StayPricing] engine; runs inside
 * the caller's unit of work.
 */
class StayQuoting(
    private val rates: RoomTypeRateRepository,
    private val seasons: SeasonalPriceRuleRepository,
    private val vouchers: VoucherRepository,
    private val properties: PricingProperties,
    private val policies: PricingPolicies,
    private val vatRates: PricingVatRates,
    private val clock: Clock,
    private val pricing: StayPricing = StayPricing(),
) {
    fun quote(query: QuoteStayQuery): StayQuote {
        requireScope(query.accommodationId)
        query.bookingId?.let { requireId(it, "bookingId") }
        val window = window(query.accommodationId, query.checkIn, query.checkOut)
        val rooms = query.rooms.map { StayRoom(it.roomTypeId, ratePlan(it.ratePlan), it.pricedUntil) }
        val quote = price(query.accommodationId, window, rooms).copy(vatPercent = vatRates.percent(query.accommodationId))
        val code = query.voucherCode?.takeIf { it.isNotBlank() }?.let(Voucher::normalizeCode) ?: return quote
        val voucher = vouchers.findByCode(query.accommodationId, code) ?: missing("PRICING_VOUCHER_NOT_FOUND", "Voucher was not found")
        val own =
            query.bookingId?.let { booking ->
                vouchers.redemptions(query.accommodationId, booking).firstOrNull { it.voucherId == voucher.id }
            }
        val givenUp = VoucherRedemption.givenUpAfter(own, query.givenUp)
        return quote.discounted(code, voucher.shareFor(quote.subtotal, givenUp, clock.instant(), own != null))
    }

    /** One DAY night of every room, on the business date of [from], seasons applied, no voucher: the late check-out day base. */
    fun dailyRate(
        accommodationId: String,
        from: Instant,
        roomTypeIds: List<String>,
    ): Long {
        val window = window(accommodationId, from, from.plus(Duration.ofHours(24)))
        return price(accommodationId, window, roomTypeIds.map { StayRoom(it, RatePlan.DAY) }).subtotal
    }

    /**
     * B85: [hours] extra hours of the HOUR package of [roomTypeId] booked over [checkIn]–[checkOut], and that package's
     * price, both with its date's seasons; null when the room type has no rate.
     */
    fun earlyHours(
        accommodationId: String,
        roomTypeId: String,
        checkIn: Instant,
        checkOut: Instant,
        hours: Long,
    ): EarlyHoursPrice? {
        val prices = rates.list(accommodationId).firstOrNull { it.roomTypeId == roomTypeId }?.prices ?: return null
        val window = window(accommodationId, checkIn, checkOut)
        val rules = seasons.activeOverlapping(accommodationId, window.checkInDate, window.checkInDate)
        return pricing.earlyHours(roomTypeId, prices, window, hours, rules)
    }

    /**
     * What an HOUR stay late from [from] pays at each level of the late cascade, for every one of [roomTypeIds] together,
     * with the seasons of the business date of [from]; null when one has no rate yet.
     */
    fun hourLatePrices(
        accommodationId: String,
        from: Instant,
        roomTypeIds: List<String>,
    ): HourLatePrices? {
        val prices = rates.list(accommodationId).associate { it.roomTypeId to it.prices }
        if (!prices.keys.containsAll(roomTypeIds)) return null
        val date = window(accommodationId, from, from.plus(Duration.ofHours(24))).checkInDate
        val rules = seasons.activeOverlapping(accommodationId, date, date)
        return roomTypeIds.map { pricing.hourLatePrices(it, prices.getValue(it), date, rules) }.reduce(HourLatePrices::plus)
    }

    /** The stay's business dates in the accommodation's time zone, its arrival on the business date still open (B76). */
    private fun window(
        accommodationId: String,
        checkIn: Instant,
        checkOut: Instant,
    ) = StayWindow(checkIn, checkOut, properties.timeZone(accommodationId), policies.businessDayClosesAt(accommodationId))

    /** [dailyRate], or null when one of [roomTypeIds] has no rate yet. */
    fun dailyRateOrNull(
        accommodationId: String,
        from: Instant,
        roomTypeIds: List<String>,
    ): Long? {
        val priced = rates.list(accommodationId).mapTo(HashSet()) { it.roomTypeId }
        return if (priced.containsAll(roomTypeIds)) dailyRate(accommodationId, from, roomTypeIds) else null
    }

    private fun price(
        accommodationId: String,
        window: StayWindow,
        rooms: List<StayRoom>,
    ): StayQuote {
        val prices = rates.list(accommodationId).associate { it.roomTypeId to it.prices }
        // An overnight stay starting after midnight sleeps the night before its check-in date.
        val rules = seasons.activeOverlapping(accommodationId, window.checkInDate.minusDays(1), window.checkOutDate)
        val overnight = if (rooms.any { it.ratePlan == RatePlan.OVERNIGHT }) policies.overnight(accommodationId) else null
        return pricing.quote(window, rooms, prices, rules, overnight)
    }
}
