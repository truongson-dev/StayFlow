package com.diid.stayflow.billing.application.command

data class OpenReservationFolioCommand(
    val accommodationId: String,
    val reservationId: String,
    /** Existing group account selected by the desk; otherwise booking folio or a new standalone folio. */
    val sharedFolioId: String? = null,
)

/** [rooms] are the group's live rooms in their order; the last takes what is left of any split. */
data class SplitBookingFolioCommand(
    val accommodationId: String,
    val bookingId: String,
    val mode: String?,
    val rooms: List<String>,
)

data class MergeBookingFolioCommand(
    val accommodationId: String,
    val bookingId: String,
)

data class FolioPaymentCommand(
    val accommodationId: String,
    val folioId: String,
    val idempotencyKey: String,
    val amount: Long,
    val method: String,
    val reference: String?,
    val note: String?,
    val refund: Boolean = false,
    val sourcePaymentId: String? = null,
    val debtor: String? = null,
    val reservationId: String? = null,
    val contactName: String? = null,
    val contactPhone: String? = null,
    val contactEmail: String? = null,
)

data class SettleReservationCommand(
    val accommodationId: String,
    val reservationId: String,
)

data class FinishGroupFoliosCommand(
    val accommodationId: String,
    val bookingId: String,
)
