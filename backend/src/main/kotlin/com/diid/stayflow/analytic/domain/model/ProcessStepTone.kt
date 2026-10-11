package com.diid.stayflow.analytic.domain.model

import kotlin.math.floor

/** Time standard of one step: the reference length and the percent bands above it that raise the warning level. */
data class ProcessStepStandard(
    val referenceSeconds: Double?,
    val warningBands: List<Int>,
)

/**
 * How a length of time reads against a step's standard, the scale the owner console draws (Đúng hạn, Sắp trễ, Chậm,
 * Rất chậm). The declaration order is the severity order. The mapping mirrors the console's `process-step-standard.ts`
 * and `toneAgainstStandard`, so a bar and a step never disagree.
 */
enum class ProcessStepTone {
    GOOD,
    WATCH,
    WARN,
    BAD,
    ;

    companion object {
        /** Percent a length sits above its reference, rounded half up like the console; absent without a positive reference. */
        fun deviationPercent(
            seconds: Double,
            referenceSeconds: Double?,
        ): Int? {
            if (referenceSeconds == null || referenceSeconds <= 0.0) return null
            return floor((seconds - referenceSeconds) / referenceSeconds * 100 + 0.5).toInt()
        }

        /** 0 is within standard; each band the deviation reaches adds one level. */
        fun level(
            deviation: Int,
            warningBands: List<Int>,
        ): Int = warningBands.count { deviation >= it }

        /** The first band is a watch, the third (or the last of fewer) is bad. */
        fun ofLevel(
            level: Int,
            bands: Int,
        ): ProcessStepTone =
            when {
                level <= 0 -> GOOD
                level >= bands || level >= 3 -> BAD
                level == 1 -> WATCH
                else -> WARN
            }

        /** Null when the step has no standard: a missing or non-positive reference is no verdict, never zero. */
        fun against(
            seconds: Double,
            standard: ProcessStepStandard?,
        ): ProcessStepTone? {
            if (standard == null) return null
            val deviation = deviationPercent(seconds, standard.referenceSeconds) ?: return null
            return ofLevel(level(deviation, standard.warningBands), standard.warningBands.size)
        }

        /** The worst of several tones, so a case reads as bad as its worst step; null when none has a verdict. */
        fun worst(tones: Iterable<ProcessStepTone?>): ProcessStepTone? = tones.filterNotNull().maxOrNull()
    }
}
