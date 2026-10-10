package com.diid.stayflow.reporting.domain.service

import com.diid.stayflow.reporting.domain.model.AnalyticsPeriod
import com.diid.stayflow.reporting.domain.model.GuestAnalytics
import com.diid.stayflow.reporting.domain.model.Notice
import com.diid.stayflow.reporting.domain.model.NoticeTone
import com.diid.stayflow.reporting.domain.model.ReportingAccommodation
import com.diid.stayflow.reporting.domain.model.Share
import com.diid.stayflow.reporting.domain.model.StayArrivalFact
import com.diid.stayflow.reporting.domain.model.StayGuestFact
import java.math.BigDecimal
import java.math.RoundingMode

/**
 * The guest mix of a period. Which bookings count, and on which date, is [AnalyticsStays]'s definition: a *stay* is an
 * arrival that really happened (checked in or out), a cancelled or no-show booking is counted only by the cancellation
 * figure of the demand tab, never here. Every share below reads the common data of the guests declared for those stays;
 * a guest who did not give a value is left out of that chart's total, so each chart adds up to 100% of the known values.
 */
object GuestAnalyticsCalculator {
    const val TOP_NATIONALITIES = 5
    const val OTHER = "OTHER"
    const val HOME_COUNTRY = "VN"

    /** Notices need this many guests behind each figure, so a handful of people never makes a "trend". */
    private const val MIN_GUESTS = 5
    private const val MIN_PARTIES = 10
    private const val MIN_SHIFT_POINTS = 5
    private const val LONGER_STAY_RATIO = 1.5
    private const val MAX_NOTICES = 3

    private val ADULT_BANDS = listOf(18 to "A18_29", 30 to "A30_44", 45 to "A45_59")

    /** What one period's stays and guests add up to. */
    class Mix(
        val stays: Long,
        val sources: List<Share>,
        val nationalities: List<Share>,
        val ageBands: List<Share>,
        val genders: List<Share>,
        /** Stays with a declared guest, and how many of them had one or two guests. */
        val parties: Long,
        val smallParties: Long,
        /** Guests and their stay nights per nationality. */
        val nights: Map<String, Pair<Long, Long>>,
        /** Whole percent of foreign guests among those who gave a nationality, null when none did. */
        val foreignPercent: Int?,
        val knownNationalities: Long,
    )

    fun analytics(
        accommodation: ReportingAccommodation,
        period: AnalyticsPeriod,
        arrivals: List<StayArrivalFact>,
        guests: List<StayGuestFact>,
        previousArrivals: List<StayArrivalFact>,
        previousGuests: List<StayGuestFact>,
    ): GuestAnalytics {
        val mix = mix(accommodation, arrivals, guests)
        val enough = AnalyticsStays.enough(arrivals)
        return GuestAnalytics(
            period,
            AnalyticsStays.decided(arrivals).size.toLong(),
            enough,
            // Only the notices wait for enough bookings: the previous period is read for them alone, so it may be empty.
            if (enough) notices(mix, mix(accommodation, previousArrivals, previousGuests)) else emptyList(),
            mix.nationalities,
            mix.ageBands,
            mix.genders,
            mix.sources,
        )
    }

    fun mix(
        accommodation: ReportingAccommodation,
        arrivals: List<StayArrivalFact>,
        guests: List<StayGuestFact>,
    ): Mix {
        val stays = AnalyticsStays.stayed(arrivals).associateBy { it.stayId }
        val people = guests.filter { it.stayId in stays }
        val byStay = people.groupBy { it.stayId }

        val nationalities =
            people
                .mapNotNull { it.nationality }
                .groupingBy { it }
                .eachCount()
                .mapValues { it.value.toLong() }
        val ages = mutableMapOf<String, Long>()
        for (person in people) {
            val stay = stays.getValue(person.stayId)
            val year = accommodation.dateOf(stay.checkInAt).year
            ageBand(person, year)?.let { ages.merge(it, 1, Long::plus) }
        }
        val nights = mutableMapOf<String, Pair<Long, Long>>()
        for (person in people) {
            val country = person.nationality ?: continue
            val (count, total) = nights[country] ?: (0L to 0L)
            nights[country] = (count + 1) to (total + stays.getValue(person.stayId).nights)
        }
        val known = nationalities.values.sum()
        val foreign = known - (nationalities[HOME_COUNTRY] ?: 0)
        return Mix(
            stays.size.toLong(),
            AnalyticsShares.top(
                stays.values
                    .groupingBy { it.source }
                    .eachCount()
                    .mapValues { it.value.toLong() },
                TOP_SOURCES,
                OTHER,
            ),
            AnalyticsShares.top(nationalities, TOP_NATIONALITIES, OTHER),
            AnalyticsShares.of(AGE_ORDER.map { Triple(it, ages[it] ?: 0L, null) }, keepEmpty = true),
            AnalyticsShares.of(GENDER_ORDER.map { gender -> Triple(gender, people.count { it.gender == gender }.toLong(), null) }),
            byStay.size.toLong(),
            byStay.values.count { it.size <= 2 }.toLong(),
            nights,
            if (known == 0L) null else BigDecimal.valueOf(foreign * 100).divide(BigDecimal.valueOf(known), 0, RoundingMode.HALF_UP).toInt(),
            known,
        )
    }

    /** The age at the year of the stay in its band; a child without a birth year is under 18, an adult without one unknown. */
    internal fun ageBand(
        person: StayGuestFact,
        stayYear: Int,
    ): String? {
        val born = person.birthYear
        if (born == null) return if (person.ageGroup == "CHILD") "UNDER_18" else null
        val age = stayYear - born
        return when {
            age < 0 -> null
            age < ADULT_BANDS.first().first -> "UNDER_18"
            age >= SENIOR_AGE -> "A60_PLUS"
            else -> ADULT_BANDS.last { age >= it.first }.second
        }
    }

    /** At most three, in this order: longer stays, party size, foreign share shift, biggest age band, biggest source. */
    private fun notices(
        mix: Mix,
        previous: Mix,
    ): List<Notice> =
        listOfNotNull(
            longerStay(mix),
            parties(mix),
            foreignShift(mix, previous),
            mix.ageBands.maxByOrNull { it.count }?.let {
                Notice(
                    "GUEST_TOP_AGE",
                    NoticeTone.INFO,
                    mapOf(
                        "band" to it.key,
                        "percent" to it.percent,
                    ),
                )
            },
            mix.sources.filter { it.key != OTHER }.maxByOrNull { it.count }?.let {
                Notice("GUEST_TOP_SOURCE", NoticeTone.INFO, mapOf("source" to it.key, "percent" to it.percent))
            },
        ).take(MAX_NOTICES)

    /** The foreign nationality that stays longest per guest, when it stays at least 1.5 times as long as the home guests. */
    private fun longerStay(mix: Mix): Notice? {
        val home = mix.nights[HOME_COUNTRY]?.takeIf { it.first >= MIN_GUESTS && it.second > 0 } ?: return null
        val homeAverage = home.second.toDouble() / home.first
        val best =
            mix.nights
                .filter { it.key != HOME_COUNTRY && it.value.first >= MIN_GUESTS }
                .maxByOrNull { it.value.second.toDouble() / it.value.first }
                ?: return null
        val average = best.value.second.toDouble() / best.value.first
        val ratio = average / homeAverage
        if (ratio < LONGER_STAY_RATIO) return null
        return Notice(
            "GUEST_LONGER_STAY",
            NoticeTone.INFO,
            mapOf("nationality" to best.key, "nights" to oneDecimal(average), "ratio" to oneDecimal(ratio)),
        )
    }

    /** Whether most stays were of one or two guests, or of three or more; one of the two is always the majority. */
    private fun parties(mix: Mix): Notice? {
        if (mix.parties < MIN_PARTIES) return null
        val small = BigDecimal.valueOf(mix.smallParties * 100).divide(BigDecimal.valueOf(mix.parties), 0, RoundingMode.HALF_UP).toInt()
        return if (small >= 50) {
            Notice("GUEST_SMALL_PARTIES", NoticeTone.INFO, mapOf("percent" to small))
        } else {
            Notice("GUEST_LARGE_PARTIES", NoticeTone.INFO, mapOf("percent" to 100 - small))
        }
    }

    private fun foreignShift(
        mix: Mix,
        previous: Mix,
    ): Notice? {
        val now = mix.foreignPercent ?: return null
        val before = previous.foreignPercent ?: return null
        if (mix.knownNationalities < MIN_PARTIES || previous.knownNationalities < MIN_PARTIES) return null
        if (kotlin.math.abs(now - before) < MIN_SHIFT_POINTS) return null
        return Notice(
            "GUEST_FOREIGN_SHIFT",
            NoticeTone.CAUTION,
            mapOf("percent" to now, "previousPercent" to before, "direction" to if (now > before) "UP" else "DOWN"),
        )
    }

    private fun oneDecimal(value: Double): BigDecimal = BigDecimal.valueOf(value).setScale(1, RoundingMode.HALF_UP)

    private const val TOP_SOURCES = 5
    private const val SENIOR_AGE = 60
    private val AGE_ORDER = listOf("UNDER_18", "A18_29", "A30_44", "A45_59", "A60_PLUS")
    private val GENDER_ORDER = listOf("male", "female", "other")
}
