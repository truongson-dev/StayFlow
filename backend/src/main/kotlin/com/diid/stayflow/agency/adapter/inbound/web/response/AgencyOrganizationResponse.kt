package com.diid.stayflow.agency.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant

data class AgencyOrganizationResponse(
    val id: String,
    val name: String,
    val email: String,
    val phone: String?,
    val active: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
    /** Create response only: true when the email already signed in to StayFlow and the account uses that login. */
    @get:JsonInclude(JsonInclude.Include.NON_NULL) val usesExistingLogin: Boolean? = null,
)

data class AgencyPageResponse<T>(
    val items: List<T>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)
