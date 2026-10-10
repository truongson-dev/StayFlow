package com.diid.stayflow.agency.application.result

import java.time.Instant

data class AgencyOrganizationResult(
    val id: String,
    val name: String,
    val email: String,
    val phone: String?,
    val active: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
    /** Create response only: true when the email already signed in to StayFlow and the account uses that login. */
    val usesExistingLogin: Boolean? = null,
)

data class AgencyPage<T>(
    val items: List<T>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)
