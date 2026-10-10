package com.diid.stayflow.authentication.application.result

/**
 * The identity view exposed to consumers, without credentials, hashes or domain types.
 * Role and permission codes pass through unchanged; their meaning belongs to the domain that defines them.
 */
data class AuthenticatedIdentityResult(
    val type: String,
    val id: String,
    val accommodationId: String?,
    val email: String?,
    val roleCodes: Set<String>,
    val permissionCodes: Set<String>,
    /** Trusted human access-token or guest cookie device-session reference; never accepted from request JSON. */
    val sessionId: String? = null,
    /** The caller's own display name (Staff profile, Owner or Admin account); null when none is kept here. */
    val name: String? = null,
    /** Guests only: name of the accommodation holding the guest's own reservation; null for every other subject. */
    val accommodationName: String? = null,
    /** Guests only: code of the reservation's own room; null for every other subject. */
    val roomCode: String? = null,
    /** The caller's own contact phone (Staff profile, Owner account); null for every other subject or when none is kept. */
    val phone: String? = null,
    /** Guests only: StayFlow itself is the PMS of the guest's own accommodation; null for every other subject. */
    val nativePms: Boolean? = null,
    /** The request that proved this identity came through the private admin network; later reads of it keep that origin. */
    val viaAdminNetwork: Boolean = false,
)
