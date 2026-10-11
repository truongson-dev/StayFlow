package com.diid.stayflow.inventory.application.result

/** VAT-inclusive display lines; [total] uses the same VAT-part rounding as the placed order and folio. */
data class GuestOrderPreviewResult(
    val items: List<GuestOrderLineResult>,
    val total: Long,
)
