package com.diid.stayflow.pricing.domain.model

import java.time.LocalTime

/** `stay.surcharge` as pricing reads it; Configuration validates the values and their tier order. */
data class SurchargePolicy(
    val earlyCheckInPerHour: Long,
    val lateCheckOutPerHour: Long,
    val graceMinutes: Int,
    val roundingBlockMinutes: Int,
    val halfDayAfterHours: Int,
    val fullDayAfterHours: Int,
    val extensionRequiredAfterHours: Int,
    val halfDayPercent: Int,
    val fullDayPercent: Int,
    val autoApplyToFolio: Boolean,
)

/**
 * `stay.check_in_out`: the hotel's standard check-in and check-out times. A DAY stay is surcharged against them, like
 * ezCloud's "giờ nhận/trả phòng tiêu chuẩn"; HOUR and OVERNIGHT stays keep their booked or overnight-window times.
 */
data class StandardStayTimes(
    val checkIn: LocalTime,
    val checkOut: LocalTime,
)

/** OVERNIGHT is the one overnight price an HOUR stay owes once it is late past the hotel's overnight start. */
enum class SurchargeTier { NONE, HOURLY, OVERNIGHT, HALF_DAY, FULL_DAY }

/**
 * [overMinutes] is how early or late the guest is, in started minutes. [billedMinutes] is the rounded hourly
 * charge base for HOURLY and the chargeable minutes after grace for HALF_DAY / FULL_DAY.
 */
data class SurchargeCharge(
    val tier: SurchargeTier,
    val overMinutes: Long,
    val billedMinutes: Long,
    val amount: Long,
    val dailyRate: Long? = null,
)

/**
 * B85: what an HOUR package's early arrival costs before the cap: [extraHours] prices the extra hours at the package's
 * extra-hour price, [packagePrice] is the booked package, which the surcharge never exceeds.
 */
data class EarlyHoursPrice(
    val extraHours: Long,
    val packagePrice: Long,
)

/**
 * What an HOUR stay late for a check-out pays at each level of the late cascade, for every room together and with the
 * seasons of the date the lateness starts on: one [extraHour], one [overnight] and one [day] price.
 */
data class HourLatePrices(
    val extraHour: Long,
    val overnight: Long,
    val day: Long,
) {
    operator fun plus(other: HourLatePrices) =
        HourLatePrices(
            Math.addExact(extraHour, other.extraHour),
            Math.addExact(overnight, other.overnight),
            Math.addExact(day, other.day),
        )
}

/** An HOUR stay's late check-out: [nights] whole days (level 2, priced by their dates by the caller) and [charge] for the rest. */
data class HourLateCharge(
    val nights: Int,
    val charge: SurchargeCharge,
)
