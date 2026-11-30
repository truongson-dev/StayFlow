package com.diid.stayflow.authentication.domain.model

/** How to reach an Owner, as the Owner registered it; never a credential. */
data class OwnerContact(
    val id: String,
    val name: String,
    val email: String,
    val phone: String?,
    val active: Boolean,
)
