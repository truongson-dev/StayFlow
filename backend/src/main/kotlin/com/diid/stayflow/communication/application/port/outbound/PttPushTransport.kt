package com.diid.stayflow.communication.application.port.outbound

import com.diid.stayflow.communication.domain.model.PttDevice

data class PttSendResult(
    val accepted: Boolean,
    val permanentFailure: Boolean = false,
)

interface PttPushTransport {
    fun available(): Boolean

    fun send(
        devices: List<PttDevice>,
        speakerName: String,
        participantIdentity: String,
        wakeId: String,
    ): Map<String, PttSendResult>
}
