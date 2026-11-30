package com.diid.stayflow.reporting.domain.service

import com.diid.stayflow.reporting.domain.model.Share

/** Turns counts into the whole-number percentages one chart shows. */
object AnalyticsShares {
    /**
     * Percent of each count in the order given, by the largest remainder method so they add up to exactly 100 (a plain
     * rounding of 33.3 + 33.3 + 33.3 would show 99). Parts with no count are left out, except when [keepEmpty] is set for
     * an ordered scale (age bands, lead times) whose empty steps must stay in their place; no count at all gives no parts.
     */
    fun of(
        parts: List<Triple<String, Long, String?>>,
        keepEmpty: Boolean = false,
    ): List<Share> {
        val total = parts.sumOf { it.second }
        if (total == 0L) return emptyList()
        val present = if (keepEmpty) parts else parts.filter { it.second > 0 }
        val floors = present.map { it.second * 100 / total }
        val missing = (100 - floors.sum()).toInt()
        val bumped =
            present.indices
                .sortedWith(compareByDescending<Int> { present[it].second * 100 % total }.thenBy { it })
                .take(missing)
                .toSet()
        return present.mapIndexed { index, part ->
            Share(part.first, part.second, (floors[index] + if (index in bumped) 1 else 0).toInt(), part.third)
        }
    }

    fun of(counts: Map<String, Long>): List<Share> = of(counts.map { Triple(it.key, it.value, null) })

    /** The [limit] largest parts by count (ties by key) and the rest as one [otherKey] part. */
    fun top(
        counts: Map<String, Long>,
        limit: Int,
        otherKey: String,
    ): List<Share> {
        val ordered =
            counts.entries.filter { it.value > 0 }.sortedWith(
                compareByDescending<Map.Entry<String, Long>> { it.value }.thenBy { it.key },
            )
        val rest = ordered.drop(limit).sumOf { it.value }
        val parts =
            ordered.take(limit).map { Triple(it.key, it.value, null) } + if (rest > 0) listOf(Triple(otherKey, rest, null)) else emptyList()
        return of(parts)
    }
}
