package com.diid.stayflow.authentication.application.result

/**
 * A challenge reference containing no OTP and making no claim that an account exists for the email.
 */
data class ChallengeResult(
    val challengeId: String,
)
