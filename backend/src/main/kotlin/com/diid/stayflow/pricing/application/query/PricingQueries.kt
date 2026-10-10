package com.diid.stayflow.pricing.application.query

import com.diid.stayflow.pricing.application.command.PricingActor
import java.time.Instant
import java.time.LocalDate

data class PricingPageQuery(
    val page: Int = 0,
    val size: Int = 20,
)

data class ListRoomTypeRatesQuery(
    val actor: PricingActor,
    val accommodationId: String,
)

data class ListSeasonsQuery(
    val actor: PricingActor,
    val accommodationId: String,
    val active: Boolean? = null,
    val pagination: PricingPageQuery = PricingPageQuery(),
)

data class ListVouchersQuery(
    val actor: PricingActor,
    val accommodationId: String,
    val q: String? = null,
    val active: Boolean? = null,
    val pagination: PricingPageQuery = PricingPageQuery(),
)

/**
 * [ratePlan] is `HOUR`, `DAY`, `OVERNIGHT` or null (HOUR up to 6 hours, else DAY). [pricedUntil] (system quotes only)
 * is the check-out an in-house room is already priced to: the quote then prices only what the stay adds after it.
 */
data class StayRoomQuery(
    val roomTypeId: String,
    val ratePlan: String? = null,
    val pricedUntil: Instant? = null,
)

/**
 * System quote for booking. [bookingId] identifies a booking being edited so its own voucher redemption does not
 * count against the quota.
 */
data class QuoteStayQuery(
    val accommodationId: String,
    val checkIn: Instant,
    val checkOut: Instant,
    val rooms: List<StayRoomQuery>,
    val voucherCode: String? = null,
    val bookingId: String? = null,
    /** The room price leaving with the change being quoted; see `RedeemVoucherCommand`. */
    val givenUp: Long = 0,
)

/** The receptionist preview of [stay], authorized by `booking.booking.read`. */
data class PreviewStayQuoteQuery(
    val actor: PricingActor,
    val stay: QuoteStayQuery,
)

/**
 * [scheduledCheckIn] and [scheduledCheckOut] are the booked stay; a DAY [ratePlan] is surcharged from the
 * `stay.check_in_out` check-in time of the arrival's business date instead (B76). [roomTypeId] prices the arrival night
 * that caps a DAY or OVERNIGHT charge, or the HOUR package (over the booked stay) whose extra hours an early HOUR
 * arrival buys, capped at that package (B85).
 */
data class QuoteEarlyCheckInQuery(
    val accommodationId: String,
    val scheduledCheckIn: Instant,
    val scheduledCheckOut: Instant,
    val actualCheckIn: Instant,
    val roomTypeId: String,
    val ratePlan: String,
)

/**
 * [roomTypeIds] lists one entry per sold room (repeat a type for several rooms of it) and [ratePlans] their plans in
 * the same order: when every room is DAY the surcharge runs from the `stay.check_in_out` check-out time of the
 * [scheduledCheckOut] date instead of the booked time, unless the booked time is later.
 *
 * [departureDate] is set for rooms leaving before their booked departure date (B74, ezCloud: the late check-out
 * surcharge counts from the standard check-out time of the day the guest actually leaves): DAY rooms then run from the
 * check-out time of that date, with the same tiers and cap, and never need an extension since the booking already holds
 * the night.
 */
data class QuoteLateCheckOutQuery(
    val accommodationId: String,
    val scheduledCheckOut: Instant,
    val actualCheckOut: Instant,
    val roomTypeIds: List<String>,
    val ratePlans: List<String>,
    val departureDate: LocalDate? = null,
)
