package com.diid.stayflow.authentication.adapter.inbound.web.response

/** Returns only the challenge ID; the OTP goes to the account email, never into the API response. */
data class IdentityChallengeResponse(
    val challengeId: String,
)
