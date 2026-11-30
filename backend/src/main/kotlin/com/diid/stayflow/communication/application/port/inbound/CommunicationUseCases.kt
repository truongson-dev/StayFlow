package com.diid.stayflow.communication.application.port.inbound

import com.diid.stayflow.communication.application.command.ArchiveTaskChannelCommand
import com.diid.stayflow.communication.application.command.ChannelCommand
import com.diid.stayflow.communication.application.command.CreateChannelCommand
import com.diid.stayflow.communication.application.command.EditMessageCommand
import com.diid.stayflow.communication.application.command.EnsureTaskChannelCommand
import com.diid.stayflow.communication.application.command.ProvisionDefaultChannelsCommand
import com.diid.stayflow.communication.application.command.SendMessageCommand
import com.diid.stayflow.communication.application.command.UpdateChannelCommand
import com.diid.stayflow.communication.application.query.ListChannelsQuery
import com.diid.stayflow.communication.application.query.ListMessagesQuery
import com.diid.stayflow.communication.application.query.ReadMessageMediaQuery
import com.diid.stayflow.communication.application.result.ChannelPageResult
import com.diid.stayflow.communication.application.result.ChannelResult
import com.diid.stayflow.communication.application.result.MessageMediaResult
import com.diid.stayflow.communication.application.result.MessageResult

/** Trusted internal provisioning: a hotel without any channel gets the defaults; one that has channels keeps them. */
fun interface ProvisionDefaultChannelsUseCase {
    fun execute(command: ProvisionDefaultChannelsCommand): Int
}

fun interface EnsureTaskChannelUseCase {
    fun execute(command: EnsureTaskChannelCommand): String
}

fun interface ArchiveTaskChannelUseCase {
    fun execute(command: ArchiveTaskChannelCommand)
}

fun interface CreateChannelUseCase {
    fun execute(command: CreateChannelCommand): ChannelResult
}

fun interface UpdateChannelUseCase {
    fun execute(command: UpdateChannelCommand): ChannelResult
}

fun interface ArchiveChannelUseCase {
    fun execute(command: ChannelCommand): ChannelResult
}

fun interface ReadChannelUseCase {
    fun execute(command: ChannelCommand): ChannelResult
}

fun interface ListChannelsUseCase {
    fun execute(query: ListChannelsQuery): ChannelPageResult
}

fun interface SendMessageUseCase {
    fun execute(command: SendMessageCommand): MessageResult
}

fun interface EditMessageUseCase {
    fun execute(command: EditMessageCommand): MessageResult
}

fun interface ListMessagesUseCase {
    fun execute(query: ListMessagesQuery): List<MessageResult>
}

fun interface ReadMessageMediaUseCase {
    fun execute(query: ReadMessageMediaQuery): MessageMediaResult
}
