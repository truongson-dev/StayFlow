package com.diid.stayflow.subscription.application.command

data class SavePaymentQrCommand(
    val agencyId: String?,
    val label: String,
    val image: ByteArray,
    val expectedRevision: String?,
)
