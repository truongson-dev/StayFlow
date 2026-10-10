package com.diid.stayflow.pricing.application.service

import com.diid.stayflow.pricing.application.port.inbound.QuoteEarlyCheckInUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingPolicies
import com.diid.stayflow.pricing.application.port.outbound.PricingProperties
import com.diid.stayflow.pricing.application.port.outbound.PricingUnitOfWork
import com.diid.stayflow.pricing.application.query.QuoteEarlyCheckInQuery
import com.diid.stayflow.pricing.application.result.EarlyCheckInQuoteResult
import com.diid.stayflow.pricing.domain.exception.invalid
import com.diid.stayflow.pricing.domain.model.RatePlan
import com.diid.stayflow.pricing.domain.service.SurchargePricing

class QuoteEarlyCheckInService(
    private val work: PricingUnitOfWork,
    private val policies: PricingPolicies,
    private val properties: PricingProperties,
    private val quoting: StayQuoting,
    private val pricing: SurchargePricing = SurchargePricing(),
) : QuoteEarlyCheckInUseCase {
    override fun execute(query: QuoteEarlyCheckInQuery): EarlyCheckInQuoteResult =
        pricingOperation {
            requireScope(query.accommodationId)
            requireId(query.roomTypeId, "roomTypeId")
            val plan = ratePlan(query.ratePlan) ?: invalid("ratePlan is required", "ratePlan")
            work.execute {
                val policy = policies.surcharge(query.accommodationId)
                val zone = properties.timeZone(query.accommodationId)
                val times = policies.checkInOut(query.accommodationId)
                val closesAt = policies.businessDayClosesAt(query.accommodationId)
                val scheduled = pricing.scheduledCheckIn(query.scheduledCheckIn, plan, times, zone, closesAt)
                val charge =
                    if (plan == RatePlan.HOUR) {
                        // B85: the package buys extra hours, capped at the package itself.
                        pricing.earlyHourCheckIn(scheduled, query.actualCheckIn, policy) { hours ->
                            quoting.earlyHours(query.accommodationId, query.roomTypeId, scheduled, query.scheduledCheckOut, hours)
                        }
                    } else {
                        pricing.earlyCheckIn(scheduled, query.actualCheckIn, policy) {
                            quoting.dailyRateOrNull(query.accommodationId, scheduled, listOf(query.roomTypeId))
                        }
                    }
                EarlyCheckInQuoteResult(
                    charge.tier.name,
                    scheduled,
                    charge.overMinutes,
                    charge.billedMinutes,
                    charge.amount,
                    charge.dailyRate,
                    policy.autoApplyToFolio,
                )
            }
        }
}
