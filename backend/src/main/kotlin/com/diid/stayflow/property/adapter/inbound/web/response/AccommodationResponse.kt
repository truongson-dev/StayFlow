package com.diid.stayflow.property.adapter.inbound.web.response
import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant

data class AccommodationResponse(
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
    /** Agency client list only: the Owner's registered name, email and phone; null elsewhere. */
    val owner: AccommodationOwnerResponse? = null,
    /** Create response only, when the request made a new customer: true when its email already signed in to StayFlow. */
    @get:JsonInclude(JsonInclude.Include.NON_NULL) val usesExistingLogin: Boolean? = null,
)

data class AccommodationOwnerResponse(
    val name: String,
    val email: String,
    val phone: String?,
    val active: Boolean,
)
