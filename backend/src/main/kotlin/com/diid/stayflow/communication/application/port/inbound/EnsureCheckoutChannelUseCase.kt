package com.diid.stayflow.communication.application.port.inbound

import com.diid.stayflow.communication.application.command.EnsureCheckoutChannelCommand

fun interface EnsureCheckoutChannelUseCase {
    fun execute(command: EnsureCheckoutChannelCommand): String
}
