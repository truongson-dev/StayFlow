package com.diid.stayflow.booking.domain.model

import java.time.LocalDate

/** Business code `BK<YY>-<NNNN>` numbered per accommodation and year (contract 00 §2). */
object BookingCode {
    fun prefix(businessDate: LocalDate): String = "BK%02d-".format(businessDate.year % 100)

    /** [last] is the highest sequence already used under [prefix]; the counter widens past 9999. */
    fun next(
        prefix: String,
        last: Int,
    ): String = prefix + "%04d".format(last + 1)
}
