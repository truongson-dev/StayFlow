package com.diid.stayflow.authentication.domain.model

/** What the owning context knows about an account, without any credential. */
data class AccountProfile(
    val subject: Subject,
    val email: String,
    val active: Boolean,
    val name: String? = null,
    val phone: String? = null,
)
