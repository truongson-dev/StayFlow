package com.diid.stayflow.subscription.adapter.inbound.web.request

data class SavePaymentQrRequest(
    val label: String,
    val imageBase64: String,
    val expectedRevision: String? = null,
)
