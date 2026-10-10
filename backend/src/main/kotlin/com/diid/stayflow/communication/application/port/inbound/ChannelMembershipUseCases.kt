package com.diid.stayflow.communication.application.port.inbound
import com.diid.stayflow.communication.application.command.ChannelCommand
import com.diid.stayflow.communication.application.result.ChannelMembershipResult

fun interface JoinChannelUseCase {
    fun execute(command: ChannelCommand): ChannelMembershipResult
}

fun interface LeaveChannelUseCase {
    fun execute(command: ChannelCommand): ChannelMembershipResult
}

fun interface ReadChannelMembershipUseCase {
    fun execute(command: ChannelCommand): ChannelMembershipResult
}
