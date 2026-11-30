package com.diid.stayflow.analytic.adapter.inbound.web.request

import com.fasterxml.jackson.databind.PropertyNamingStrategies
import com.fasterxml.jackson.databind.annotation.JsonNaming

/** DiFlow's alert body; its tenant is this installation's accommodation. Fields this side does not use are ignored. */
@JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy::class)
@com.fasterxml.jackson.annotation.JsonIgnoreProperties(ignoreUnknown = true)
data class BottleneckAlertRequest(
    val episodeId: String,
    val source: String,
    val tenantId: String,
    val processId: String,
    val processVersion: Int,
    val status: String,
    val attentionCount: Int,
)
