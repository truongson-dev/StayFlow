package com.diid.stayflow.property.application.result
import java.time.Instant

data class AccommodationResult(
    val id: String,
    val ownerId: String,
    val name: String,
    val code: String,
    val type: String,
    val address: String?,
    val hotline: String?,
    val email: String?,
    val status: String,
    val deletedAt: Instant?,
    val createdAt: Instant,
    val updatedAt: Instant,
    val agencyId: String? = null,
    val timeZone: String,
    val pmsProfileId: String,
    /** The Owner's contact; only an Agency list of its own clients carries it, null everywhere else. */
    val owner: AccommodationOwnerResult? = null,
    /** Create response only, when the request made a new customer: true when its email already signed in to StayFlow. */
    val usesExistingLogin: Boolean? = null,
)

/** How to reach the Owner of an accommodation, as the Owner registered it. */
data class AccommodationOwnerResult(
    val name: String,
    val email: String,
    val phone: String?,
    val active: Boolean,
)
