package com.diid.stayflow.billing.adapter.inbound.web.request

import com.fasterxml.jackson.databind.annotation.JsonDeserialize

@JsonDeserialize(using = AdjustFolioRequestDeserializer::class)
data class AdjustFolioRequest(
    val amount: Long,
    val reason: String?,
    val reservationId: String? = null,
)

@JsonDeserialize(using = RecordPaymentRequestDeserializer::class)
data class RecordPaymentRequest(
    val amount: Long,
    val method: String,
    val reference: String?,
    val note: String?,
)

@JsonDeserialize(using = TransferToReceivableRequestDeserializer::class)
data class TransferToReceivableRequest(
    val amount: Long,
    val partyName: String?,
    val note: String?,
    val contactName: String?,
    val contactPhone: String?,
    val contactEmail: String?,
)

@JsonDeserialize(using = RefundPaymentRequestDeserializer::class)
data class RefundPaymentRequest(
    val amount: Long,
    val method: String,
    val reason: String?,
    val sourcePaymentId: String? = null,
)
