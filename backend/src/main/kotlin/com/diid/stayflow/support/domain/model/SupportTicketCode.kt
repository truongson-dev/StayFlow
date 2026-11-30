package com.diid.stayflow.support.domain.model

import java.time.LocalDate
import java.util.Locale

/**
 * Readable ticket code `TK<YY>-<NNNN>`, as bookings carry `BK<YY>-<NNNN>` and debts `CN<YY>-<NNNN>`: numbered from 0001
 * per hotel, or per Agency for an Agency's own tickets, within the calendar year of the opening date.
 */
object SupportTicketCode {
    fun prefix(date: LocalDate): String = "TK%02d-".format(Locale.ROOT, Math.floorMod(date.year, 100))

    /** [sequence] is the next free number under [prefix]; the counter widens past 9999. */
    fun of(
        prefix: String,
        sequence: Int,
    ): String = prefix + "%04d".format(Locale.ROOT, sequence)
}
