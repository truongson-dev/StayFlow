package com.diid.stayflow.authentication.adapter.inbound.web.response

import java.time.Instant

/** Exposes identity and unchanged role/permission codes; each consuming domain enforces its own access rules. */
data class IdentityResponse(
    val type: String,
    val id: String,
    val accommodationId: String?,
    val email: String?,
    /** The caller's own display name; null for Guests and accounts without one. */
    val name: String?,
    /** R6-web-12: the caller's own contact phone, Staff profile or Owner account; null for Agency, Admin, Guest or none. */
    val phone: String?,
    val roleCodes: Set<String>,
    val permissionCodes: Set<String>,
    /** Guests only: the hotel holding the guest's own reservation; null for every other subject. */
    val accommodationName: String?,
    /** Guests only: the reservation's own room code; null for every other subject. */
    val roomCode: String?,
    /** Guests only: StayFlow itself is the PMS of the guest's own hotel; null for every other subject. */
    val nativePms: Boolean?,
    /** Human sessions only: when this sign-in happened (token refreshes keep it); null for Guests. */
    val signedInAt: Instant? = null,
)
