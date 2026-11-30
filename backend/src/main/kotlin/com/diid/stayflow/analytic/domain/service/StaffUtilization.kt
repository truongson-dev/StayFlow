package com.diid.stayflow.analytic.domain.service

import java.time.Instant

/** A half-open stretch of time [from, to). */
data class TimeSpan(
    val from: Instant,
    val to: Instant,
)

/**
 * How much of the time a person was on shift they had work in hand: the time with at least one open, unpaused task,
 * over the time on shift. Overlapping tasks count once, and work outside a shift does not count at all.
 */
class StaffUtilization private constructor(
    private val shifts: List<TimeSpan>,
    private val worked: List<TimeSpan>,
) {
    /** Share of the shift time inside [window] that was worked, as a whole percent; null when none of it was on shift. */
    fun percent(window: TimeSpan): Int? {
        val onShift = within(shifts, window)
        if (onShift == 0L) return null
        return Math.round(within(worked, window) * 100.0 / onShift).toInt()
    }

    private fun within(
        spans: List<TimeSpan>,
        window: TimeSpan,
    ) = spans.sumOf { maxOf(0L, minOf(it.to, window.to).toEpochMilli() - maxOf(it.from, window.from).toEpochMilli()) }

    companion object {
        /** [busy] is every stretch a task was held, in any order and overlapping; only what falls on [shifts] counts. */
        fun of(
            shifts: List<TimeSpan>,
            busy: List<TimeSpan>,
        ): StaffUtilization {
            val onShift = merge(shifts)
            return StaffUtilization(onShift, intersect(merge(busy), onShift))
        }

        /** [span] with the [removed] stretches taken out. */
        fun without(
            span: TimeSpan,
            removed: List<TimeSpan>,
        ): List<TimeSpan> {
            var cursor = span.from
            val kept = mutableListOf<TimeSpan>()
            for (cut in merge(removed)) {
                if (cut.from > cursor) kept += TimeSpan(cursor, minOf(cut.from, span.to))
                cursor = maxOf(cursor, cut.to)
            }
            if (cursor < span.to) kept += TimeSpan(cursor, span.to)
            return kept.filter { it.to > it.from }
        }

        private fun merge(spans: List<TimeSpan>): List<TimeSpan> {
            val merged = mutableListOf<TimeSpan>()
            for (span in spans.filter { it.to > it.from }.sortedBy { it.from }) {
                val last = merged.lastOrNull()
                if (last != null && span.from <= last.to) {
                    merged[merged.lastIndex] = TimeSpan(last.from, maxOf(last.to, span.to))
                } else {
                    merged += span
                }
            }
            return merged
        }

        private fun intersect(
            left: List<TimeSpan>,
            right: List<TimeSpan>,
        ): List<TimeSpan> {
            val out = mutableListOf<TimeSpan>()
            var i = 0
            var j = 0
            while (i < left.size && j < right.size) {
                val from = maxOf(left[i].from, right[j].from)
                val to = minOf(left[i].to, right[j].to)
                if (to > from) out += TimeSpan(from, to)
                if (left[i].to < right[j].to) i++ else j++
            }
            return out
        }
    }
}
