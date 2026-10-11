package com.diid.stayflow.communication.application.command

data class SubscribeCommunicationStreamCommand(
    val accommodationId: String,
    val channelId: String,
    val token: String,
)
