package com.diid.stayflow.billing.application.command

/** A shared-account correction; room settlement shares are allocated explicitly through the allocation use case. */
data class FolioAdjustmentCommand(
    val accommodationId: String,
    val folioId: String,
    val amount: Long,
    val reason: String?,
    val idempotencyKey: String,
    /** The room the correction belongs to; a folio with several rooms must name it. */
    val reservationId: String? = null,
)
