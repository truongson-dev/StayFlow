package com.diid.stayflow.communication.application.command

data class RegisterPttDeviceCommand(
    val actor: CommunicationActorInput,
    val accommodationId: String,
    val channelId: String,
    val deviceId: String,
    val channelUuid: String,
    val token: String,
)

data class RevokePttDeviceCommand(
    val actor: CommunicationActorInput,
    val accommodationId: String,
    val channelId: String,
    val deviceId: String,
)

data class SignalVoiceTransmissionCommand(
    val actor: CommunicationActorInput,
    val accommodationId: String,
    val channelId: String,
    val sessionId: String,
    val transmitting: Boolean,
)

data class AcknowledgePttWakeCommand(
    val actor: CommunicationActorInput,
    val accommodationId: String,
    val channelId: String,
    val deviceId: String,
    val wakeId: String,
)
