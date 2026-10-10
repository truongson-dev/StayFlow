package com.diid.stayflow.communication.application.query

data class ReadChannelMessageNotificationPolicyQuery(
    val accommodationId: String,
    val channelId: String,
    val messageId: String,
    val staffId: String,
)
