package com.diid.stayflow.analytic.application.command

/** One DiFlow bottleneck episode as delivered; [accessToken] is what the caller presented, unverified. */
data class ReceiveBottleneckAlertCommand(
    val accessToken: String?,
    val episodeId: String,
    val source: String,
    val accommodationId: String,
    val processId: String,
    val processVersion: Int,
    val status: String,
    val attentionCount: Int,
)
