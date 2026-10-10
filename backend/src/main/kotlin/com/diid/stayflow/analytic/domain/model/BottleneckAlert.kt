package com.diid.stayflow.analytic.domain.model

import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire

/** DiFlow opened a bottleneck episode on one process of one accommodation. An episode is announced once, so its id identifies the alert. */
class BottleneckAlert(
    val episodeId: String,
    val accommodationId: String,
    val processId: String,
    val processVersion: Int,
    val status: String,
    val attentionCount: Int,
) {
    init {
        analyticRequire(
            episodeId.isNotBlank() && episodeId.length <= 200 && accommodationId.isNotBlank() && processId.isNotBlank() &&
                processVersion >= 1,
            AnalyticFailureKind.INVALID_INPUT,
            "Episode, accommodation and process are required",
        )
        analyticRequire(status in ATTENTION && attentionCount >= 1, AnalyticFailureKind.INVALID_INPUT, "An alert names a slowed process")
    }

    private companion object {
        val ATTENTION = setOf("YELLOW", "ORANGE", "RED")
    }
}
