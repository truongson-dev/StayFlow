package com.diid.stayflow.guest.application.port.outbound

import com.diid.stayflow.guest.domain.model.SealedPersonalData

interface CheckinSubmissionProtection {
    fun sealSubmissionToken(
        accommodationId: String,
        requestHash: String,
        token: String,
    ): SealedPersonalData

    fun openSubmissionToken(
        accommodationId: String,
        requestHash: String,
        sealed: SealedPersonalData,
    ): String
}
