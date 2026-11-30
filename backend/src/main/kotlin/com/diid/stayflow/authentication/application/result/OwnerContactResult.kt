package com.diid.stayflow.authentication.application.result

/** How to reach an Owner: the name, email and phone the Owner registered with. */
data class OwnerContactResult(
    val id: String,
    val name: String,
    val email: String,
    val phone: String?,
    val active: Boolean,
)
