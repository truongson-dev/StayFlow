package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.BookingSurcharges
import com.diid.stayflow.booking.application.port.outbound.SurchargeQuote
import com.diid.stayflow.booking.domain.service.EarlyCheckInQuote
import com.diid.stayflow.pricing.application.port.inbound.QuoteEarlyCheckInUseCase
import com.diid.stayflow.pricing.application.port.inbound.QuoteLateCheckOutUseCase
import com.diid.stayflow.pricing.application.query.QuoteEarlyCheckInQuery
import com.diid.stayflow.pricing.application.query.QuoteLateCheckOutQuery
import java.time.Instant
import java.time.LocalDate

/** Pricing's `stay.surcharge` quotes; they join the booking transaction. */
class PricingBookingSurchargesAdapter(
    private val early: QuoteEarlyCheckInUseCase,
    private val late: QuoteLateCheckOutUseCase,
) : BookingSurcharges {
    override fun earlyCheckIn(
        accommodationId: String,
        scheduledCheckIn: Instant,
        scheduledCheckOut: Instant,
        actualCheckIn: Instant,
        roomTypeId: String,
        ratePlan: String,
    ): EarlyCheckInQuote =
        bookingContext {
            early
                .execute(
                    QuoteEarlyCheckInQuery(accommodationId, scheduledCheckIn, scheduledCheckOut, actualCheckIn, roomTypeId, ratePlan),
                ).let {
                    EarlyCheckInQuote(it.tier, it.scheduledCheckIn, it.earlyMinutes, it.amount, it.autoApplyToFolio)
                }
        }

    override fun lateCheckOut(
        accommodationId: String,
        scheduledCheckOut: Instant,
        actualCheckOut: Instant,
        roomTypeIds: List<String>,
        ratePlans: List<String>,
        departureDate: LocalDate?,
    ): SurchargeQuote =
        bookingContext {
            late
                .execute(
                    QuoteLateCheckOutQuery(accommodationId, scheduledCheckOut, actualCheckOut, roomTypeIds, ratePlans, departureDate),
                ).let {
                    SurchargeQuote(it.tier, it.amount, it.autoApplyToFolio, it.scheduledCheckOut, it.overdueNights, it.lateMinutes)
                }
        }
}
