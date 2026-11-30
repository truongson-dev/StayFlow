package com.diid.stayflow.property.domain.model

import com.diid.stayflow.property.domain.exception.invalid
import java.time.Instant

/** The currency an external PMS showed its prices in at a catalog import; StayFlow keeps prices in VND only. */
enum class PmsCatalogCurrency {
    VND,
    OTHER,

    /** The PMS showed no currency where it was read, or the reading did not reach it. */
    UNKNOWN,
    ;

    companion object {
        /** An absent value is [UNKNOWN]; any other value outside the three is refused. */
        fun of(value: String?): PmsCatalogCurrency =
            if (value == null) {
                UNKNOWN
            } else {
                entries.firstOrNull { it.name == value }
                    ?: invalid("PMS catalog currency must be VND, OTHER or UNKNOWN", params = mapOf("field" to "currency"))
            }
    }
}

/** The last whole catalog import from the hotel's external PMS, shared by every device that syncs the hotel. */
data class PmsCatalogSync(
    val at: Instant,
    val currency: PmsCatalogCurrency,
)
