package com.diid.stayflow.support.application.command

/** [captchaToken] is the reCAPTCHA response from the visitor's browser; [language] is the website language the form was filled in. */
data class SubmitTrialRequestCommand(
    val fullName: String,
    val phone: String,
    val email: String,
    val need: String,
    val note: String?,
    val captchaToken: String?,
    val language: String,
)

data class ClaimTrialRequestCommand(
    val id: String,
)

/** [cancelReason] names a `TrialRequestCancelReason` and is required when cancelling; [cancelNote] stays internal. */
data class ChangeTrialRequestStatusCommand(
    val id: String,
    val status: String,
    val cancelReason: String? = null,
    val cancelNote: String? = null,
)

data class ReleaseTrialRequestCommand(
    val id: String,
)
