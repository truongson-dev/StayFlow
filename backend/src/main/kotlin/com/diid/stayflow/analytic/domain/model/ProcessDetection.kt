package com.diid.stayflow.analytic.domain.model

/** DiFlow's verdict on one step: how entering [elementId] from [fromElementId] compares with its own baseline. */
data class TransitionDetection(
    val fromElementId: String?,
    val elementId: String,
    val status: String,
    val score: Double?,
    val confidence: Double,
    val currentCount: Int,
    val baselineCount: Int,
    val currentMedianSeconds: Double,
    val baselineMedianSeconds: Double,
    val slowdownRatio: Double?,
    val delayedCount: Int?,
    val reasons: List<String>,
)

/** Scores exist only once [finishedCases] reaches [requiredCases]; until then [transitions] is empty and the map is uncoloured. */
data class ProcessDetection(
    val processVersion: Int,
    val unlocked: Boolean,
    val finishedCases: Int,
    val requiredCases: Int,
    val transitions: List<TransitionDetection>,
)

/** One process in a list: its worst scored verdict and how many steps are slower than their baseline. */
data class ProcessHealth(
    val status: String,
    val attentionCount: Int,
)

/** Until DiFlow scores a step the process has no verdict of its own, whatever single steps report. */
fun ProcessDetection.health(): ProcessHealth {
    val scored = if (unlocked) transitions.filter { it.status in SEVERITY } else emptyList()
    return ProcessHealth(
        scored.maxByOrNull { SEVERITY.indexOf(it.status) }?.status ?: "INSUFFICIENT_DATA",
        scored.count {
            it.status !=
                SEVERITY.first()
        },
    )
}

/** DiFlow verdicts from healthy to worst. */
private val SEVERITY = listOf("GREEN", "YELLOW", "ORANGE", "RED")
