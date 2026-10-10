package com.diid.stayflow.support.application.result

import java.time.Instant

data class TrialRequestResult(
    val id: String,
    val code: String,
    val fullName: String,
    /** Null when the caller may not see the customer contact (another Agency holds the request). */
    val phone: String?,
    val email: String?,
    val need: String,
    val note: String?,
    val status: String,
    val claimedByAgencyId: String?,
    val claimedByAgencyName: String?,
    val claimedAt: Instant?,
    /** Shown with the contact: hidden from an Agency that does not hold the request. */
    val cancelReason: String?,
    val cancelNote: String?,
    val createdAt: Instant,
    val updatedAt: Instant,
    val canHandle: Boolean = false,
)
