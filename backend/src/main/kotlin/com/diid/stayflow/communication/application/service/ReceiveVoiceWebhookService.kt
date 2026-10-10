package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.port.inbound.ReceiveVoiceWebhookUseCase
import com.diid.stayflow.communication.application.port.outbound.VoiceWebhookVerification

class ReceiveVoiceWebhookService(
    private val verification: VoiceWebhookVerification,
    private val reconcile: ReconcileVoiceService,
) : ReceiveVoiceWebhookUseCase {
    override fun execute(
        body: ByteArray,
        authorization: String,
    ) {
        verification.verify(body, authorization)?.let(reconcile::reconcile)
    }
}
