package com.diid.stayflow.authentication.domain.model

import java.time.Instant

data class OwnerRegistration(
    val id: String,
    val name: String,
    val email: String,
    val phone: String?,
    val loginIdentityId: String,
    val createdAt: Instant,
) {
    init {
        require(id.isNotBlank() && name.isNotBlank() && name.length <= 200 && (phone?.length ?: 0) <= 50 && loginIdentityId.isNotBlank())
    }
}
