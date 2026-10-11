package com.diid.stayflow.authentication.domain.model

/**
 * Includes state that must be saved after rejection, such as an increased failure count or a locked OTP.
 */
data class OtpAttempt(
    val challenge: OtpChallenge,
    val accepted: Boolean,
)
