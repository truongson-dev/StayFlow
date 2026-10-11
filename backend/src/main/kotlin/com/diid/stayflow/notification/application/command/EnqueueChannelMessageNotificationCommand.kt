package com.diid.stayflow.notification.application.command

data class EnqueueChannelMessageNotificationCommand(
    val accommodationId: String,
    val channelId: String,
    val messageId: String,
    val senderName: String,
    val preview: String,
    val recipientStaffIds: Set<String>,
    val params: Map<String, Any> = emptyMap(),
)
