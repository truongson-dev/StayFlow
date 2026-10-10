package com.diid.stayflow.pricing.adapter.outbound.crosscontext

import com.diid.stayflow.configuration.application.port.inbound.ReadPmsPoliciesUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingPolicies
import com.diid.stayflow.pricing.domain.model.OvernightWindow
import com.diid.stayflow.pricing.domain.model.StandardStayTimes
import com.diid.stayflow.pricing.domain.model.SurchargePolicy
import java.time.LocalTime

/**
 * `stay.surcharge`, `stay.overnight`, `stay.check_in_out` and the business-day close of the accommodation;
 * PmsPoliciesUnavailable becomes PRICING_UNAVAILABLE.
 */
class ConfigurationPolicyAdapter(
    private val policies: ReadPmsPoliciesUseCase,
) : PricingPolicies {
    override fun surcharge(accommodationId: String): SurchargePolicy {
        val policy = pricingContext { policies.execute(accommodationId) }.staySurcharge
        return SurchargePolicy(
            policy.earlyCheckInPerHour,
            policy.lateCheckOutPerHour,
            policy.graceMinutes,
            policy.roundingBlockMinutes,
            policy.halfDayAfterHours,
            policy.fullDayAfterHours,
            policy.extensionRequiredAfterHours,
            policy.halfDayPercent,
            policy.fullDayPercent,
            policy.autoApplyToFolio,
        )
    }

    override fun overnight(accommodationId: String): OvernightWindow {
        val policy = pricingContext { policies.execute(accommodationId) }.stayOvernight
        return OvernightWindow(policy.start, policy.end)
    }

    override fun checkInOut(accommodationId: String): StandardStayTimes {
        val policy = pricingContext { policies.execute(accommodationId) }.stayCheckInOut
        return StandardStayTimes(policy.checkIn, policy.checkOut)
    }

    override fun businessDayClosesAt(accommodationId: String): LocalTime =
        pricingContext { policies.execute(accommodationId) }.cashShiftMode.businessDayClosesAt
}
