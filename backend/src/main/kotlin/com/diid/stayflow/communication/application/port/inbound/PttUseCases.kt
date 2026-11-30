package com.diid.stayflow.communication.application.port.inbound

import com.diid.stayflow.communication.application.command.RegisterPttDeviceCommand
import com.diid.stayflow.communication.application.command.RevokePttDeviceCommand
import com.diid.stayflow.communication.application.command.SignalVoiceTransmissionCommand
import com.diid.stayflow.communication.application.result.PttDeviceResult

fun interface RegisterPttDeviceUseCase {
    fun execute(command: RegisterPttDeviceCommand): PttDeviceResult
}

fun interface RevokePttDeviceUseCase {
    fun execute(command: RevokePttDeviceCommand)
}

fun interface SignalVoiceTransmissionUseCase {
    fun execute(command: SignalVoiceTransmissionCommand)
}

fun interface AcknowledgePttWakeUseCase {
    fun execute(command: com.diid.stayflow.communication.application.command.AcknowledgePttWakeCommand)
}
