package com.diid.stayflow.inventory.application.result

/** The [total] before VAT of a desk sale at today's prices and the [guestTotal] it collects with VAT added. */
data class ServiceOrderPreviewResult(
    val total: Long,
    val guestTotal: Long,
)
