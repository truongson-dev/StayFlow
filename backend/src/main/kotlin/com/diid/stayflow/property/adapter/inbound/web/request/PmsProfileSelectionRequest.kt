package com.diid.stayflow.property.adapter.inbound.web.request

/** The profile to run; null or blank is refused because every accommodation runs exactly one PMS (StayFlow by default). */
data class PmsProfileSelectionRequest(
    val profileId: String? = null,
    val challengeId: String = "",
    val code: String = "",
)
