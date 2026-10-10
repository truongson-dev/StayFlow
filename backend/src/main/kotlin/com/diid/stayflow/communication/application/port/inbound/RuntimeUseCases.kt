package com.diid.stayflow.communication.application.port.inbound
import com.diid.stayflow.communication.application.command.LeaveVoiceSessionCommand
import com.diid.stayflow.communication.application.command.VoiceChannelCommand
import com.diid.stayflow.communication.application.command.VoiceSessionCommand
import com.diid.stayflow.communication.application.query.VoiceHistoryQuery
import com.diid.stayflow.communication.application.query.VoiceParticipantsQuery
import com.diid.stayflow.communication.application.result.VoiceJoinResult
import com.diid.stayflow.communication.application.result.VoiceParticipantsResult
import com.diid.stayflow.communication.application.result.VoiceSessionResult

fun interface OpenVoiceChannelUseCase {
    fun execute(command: VoiceChannelCommand)
}

fun interface CloseVoiceChannelUseCase {
    fun execute(command: VoiceChannelCommand)
}

fun interface JoinVoiceChannelUseCase {
    fun execute(command: VoiceChannelCommand): VoiceJoinResult
}

fun interface LeaveVoiceSessionUseCase {
    fun execute(command: LeaveVoiceSessionCommand): VoiceSessionResult
}

fun interface HeartbeatVoiceSessionUseCase {
    fun execute(command: VoiceSessionCommand): VoiceSessionResult
}

fun interface ReadVoiceHistoryUseCase {
    fun execute(query: VoiceHistoryQuery): List<VoiceSessionResult>
}

fun interface ReconcileVoiceUseCase {
    fun execute()
}

fun interface ReceiveVoiceWebhookUseCase {
    fun execute(
        body: ByteArray,
        authorization: String,
    )
}

fun interface ReadVoiceParticipantsUseCase {
    fun execute(query: VoiceParticipantsQuery): VoiceParticipantsResult
}
