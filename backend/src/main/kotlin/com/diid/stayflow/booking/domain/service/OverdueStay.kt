package com.diid.stayflow.booking.domain.service

import com.diid.stayflow.booking.domain.model.PricedDate
import java.time.LocalDate

/** What pricing quoted for the night dates of a stay: [baseAmount] is the share of [dates] before seasons. */
data class QuotedNights(
    val dates: List<PricedDate>,
    val baseAmount: Long,
)

/**
 * A nightly stay left on past its booked check-out owes the nights it slept after it, each at the real price of its
 * date and charged like an extension charges them, so a guest who has slept through two more nights pays two more
 * nights and not a surcharge. [nights] are all the nights owed; [added] are those the row is not priced for yet, with
 * [addedBase] their share of the base amount, so that a checkout repeated or confirmed later adds only what is new.
 * Early departure is another matter ([DepartureChange]): it drops nights the guest did not sleep.
 */
data class OverdueStay(
    val nights: List<PricedDate>,
    val added: List<PricedDate>,
    val addedBase: Long,
) {
    val addedTotal get() = added.fold(0L) { sum, date -> Math.addExact(sum, date.amount) }

    companion object {
        /**
         * The [count] nights from [first], the booked departure date. [priced] are the dates the row already holds;
         * [quote] is asked only when some are missing and returns the stay's nights as pricing quotes them.
         */
        fun of(
            first: LocalDate,
            count: Int,
            priced: List<PricedDate>,
            quote: () -> QuotedNights,
        ): OverdueStay {
            val owed = (0 until count).map { first.plusDays(it.toLong()) }
            val held = priced.associateBy { it.date }
            val missing = owed.filter { it !in held }
            if (missing.isEmpty()) return OverdueStay(owed.map { held.getValue(it) }, emptyList(), 0)
            val quoted = quote()
            val added = quoted.dates.filter { it.date in missing }
            check(added.size == missing.size) { "Pricing quoted no price for every overdue night" }
            val base = Math.multiplyExact(quoted.baseAmount / quoted.dates.size, added.size.toLong())
            val byDate = added.associateBy { it.date }
            return OverdueStay(owed.map { held[it] ?: byDate.getValue(it) }, added, base)
        }
    }
}
