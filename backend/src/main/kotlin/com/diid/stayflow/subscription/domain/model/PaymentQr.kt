package com.diid.stayflow.subscription.domain.model

import com.diid.stayflow.subscription.domain.exception.invalid
import java.time.Instant

/** Opaque bank-issued QR image. This record has no payment or entitlement state. */
data class PaymentQr(
    val scope: String,
    val agencyId: String?,
    val label: String,
    val png: ByteArray,
    val revision: String,
    val updatedAt: Instant,
) {
    init {
        if (scope != scope(agencyId) || label.isBlank() || label != label.trim() || label.length > 120 ||
            png.isEmpty() || png.size > MAX_IMAGE_BYTES || revision.isBlank()
        ) {
            invalid("Invalid payment QR")
        }
    }

    companion object {
        /** The most a stored (normalized) QR image may weigh: 1 MiB. */
        const val MAX_IMAGE_BYTES = 1_048_576

        fun scope(agencyId: String?) = agencyId?.let { "agency:$it" } ?: "company"
    }
}
