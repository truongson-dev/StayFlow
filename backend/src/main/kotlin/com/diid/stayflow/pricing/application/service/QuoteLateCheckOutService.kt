package com.diid.stayflow.pricing.application.service

import com.diid.stayflow.pricing.application.port.inbound.QuoteLateCheckOutUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingPolicies
import com.diid.stayflow.pricing.application.port.outbound.PricingProperties
import com.diid.stayflow.pricing.application.port.outbound.PricingUnitOfWork
import com.diid.stayflow.pricing.application.query.QuoteLateCheckOutQuery
import com.diid.stayflow.pricing.application.result.LateCheckOutQuoteResult
import com.diid.stayflow.pricing.domain.exception.invalid
import com.diid.stayflow.pricing.domain.model.RatePlan
import com.diid.stayflow.pricing.domain.model.SurchargeCharge
import com.diid.stayflow.pricing.domain.service.StayPricing
import com.diid.stayflow.pricing.domain.service.SurchargePricing
import java.time.Instant

class QuoteLateCheckOutService(
    private val work: PricingUnitOfWork,
    private val policies: PricingPolicies,
    private val quoting: StayQuoting,
    private val properties: PricingProperties,
    private val pricing: SurchargePricing = SurchargePricing(),
) : QuoteLateCheckOutUseCase {
    override fun execute(query: QuoteLateCheckOutQuery): LateCheckOutQuoteResult =
        pricingOperation {
            requireScope(query.accommodationId)
            if (query.roomTypeIds.isEmpty() || query.roomTypeIds.size > StayPricing.MAX_ROOMS) {
                invalid("roomTypeIds must contain 1 to ${StayPricing.MAX_ROOMS} entries", "roomTypeIds")
            }
            if (query.ratePlans.size != query.roomTypeIds.size) invalid("ratePlans must list one plan per room type", "ratePlans")
            val plans = query.ratePlans.map { ratePlan(it) ?: invalid("ratePlans is required", "ratePlans") }
            work.execute {
                val policy = policies.surcharge(query.accommodationId)
                val zone = properties.timeZone(query.accommodationId)
                val times = policies.checkInOut(query.accommodationId)
                val scheduled = pricing.scheduledCheckOut(query.scheduledCheckOut, plans, times, zone, query.departureDate)
                if (plans.any { it == RatePlan.HOUR }) {
                    // An HOUR package pays the late cascade, whatever its lateness.
                    val overnightStart = policies.overnight(query.accommodationId).start
                    val hour =
                        pricing.hourLateCheckOut(scheduled, query.actualCheckOut, policy, overnightStart, zone) { from ->
                            quoting.hourLatePrices(query.accommodationId, from, query.roomTypeIds)
                        }
                    return@execute result(hour.charge, policy.autoApplyToFolio, scheduled, hour.nights)
                }
                // A nightly stay left on past the threshold owes whole nights, priced by their dates by the caller; the
                // rest runs through the tiers from there.
                val early = scheduled.isBefore(query.scheduledCheckOut)
                val nights = if (early) 0 else pricing.overdueNights(scheduled, query.actualCheckOut, policy)
                val from = scheduled.atZone(zone).plusDays(nights.toLong()).toInstant()
                val charge =
                    pricing.lateCheckOut(from, query.actualCheckOut, policy) {
                        quoting.dailyRateOrNull(query.accommodationId, from, query.roomTypeIds)
                    }
                result(charge, policy.autoApplyToFolio, scheduled, nights)
            }
        }

    private fun result(
        charge: SurchargeCharge,
        autoApply: Boolean,
        scheduled: Instant,
        nights: Int,
    ) = LateCheckOutQuoteResult(
        charge.tier.name,
        charge.overMinutes,
        charge.billedMinutes,
        charge.amount,
        charge.dailyRate,
        autoApply,
        scheduled,
        nights,
    )
}
