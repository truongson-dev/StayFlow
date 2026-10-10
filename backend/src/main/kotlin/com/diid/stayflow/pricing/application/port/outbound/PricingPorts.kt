package com.diid.stayflow.pricing.application.port.outbound

import com.diid.stayflow.pricing.application.command.PricingActor
import com.diid.stayflow.pricing.domain.model.OvernightWindow
import com.diid.stayflow.pricing.domain.model.PricingRoomType
import com.diid.stayflow.pricing.domain.model.StandardStayTimes
import com.diid.stayflow.pricing.domain.model.SurchargePolicy
import java.time.LocalTime
import java.time.ZoneId

/** Joins the caller's transaction when one is active. */
interface PricingUnitOfWork {
    fun <T> execute(block: () -> T): T
}

fun interface PricingIdentity {
    fun current(): PricingActor
}

/** Permission and accommodation scope (Owner by ownership, Staff by explicit grant) decided by Authorization. */
interface PricingAuthorization {
    fun allows(
        actor: PricingActor,
        accommodationId: String,
        permission: String,
    ): Boolean

    fun require(
        actor: PricingActor,
        accommodationId: String,
        permission: String,
    )
}

interface PricingProperties {
    /** Business time zone; PRICING_NOT_FOUND when the accommodation is missing or deleted. */
    fun timeZone(accommodationId: String): ZoneId

    /** Active and inactive room types of the accommodation. */
    fun roomTypes(accommodationId: String): List<PricingRoomType>

    /** StayFlow is the accommodation's PMS; an external PMS prices its stays itself (T11). */
    fun native(accommodationId: String): Boolean
}

interface PricingPolicies {
    fun surcharge(accommodationId: String): SurchargePolicy

    /** `stay.overnight`: the one night the OVERNIGHT plan sells. */
    fun overnight(accommodationId: String): OvernightWindow

    /** `stay.check_in_out`: the standard times a DAY stay's early and late surcharges run from. */
    fun checkInOut(accommodationId: String): StandardStayTimes

    /**
     * The accommodation's one business-day close (`finance.cash_shift_mode.businessDayClosesAt`, the next morning),
     * which also ends the cash day and runs the no-shows: an arrival before it belongs to the previous business date.
     */
    fun businessDayClosesAt(accommodationId: String): LocalTime
}

/** The accommodation's `tax.vat` percent while VAT is on, 0 while it is off. */
fun interface PricingVatRates {
    fun percent(accommodationId: String): Int
}
