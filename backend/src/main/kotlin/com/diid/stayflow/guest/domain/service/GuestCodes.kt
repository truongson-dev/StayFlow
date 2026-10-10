package com.diid.stayflow.guest.domain.service

/** Profile codes read `G<YY>-<NNNN>`; the sequence restarts every year and widens past 9999. */
object GuestCodes {
    fun prefix(year: Int): String = "G%02d-".format(year % 100)

    fun next(
        year: Int,
        highestSequence: Int?,
    ): String = prefix(year) + "%04d".format((highestSequence ?: 0) + 1)
}
