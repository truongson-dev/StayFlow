package com.diid.stayflow.authentication.application.result

data class ActorContextResult(
    val type: String,
    val id: String,
    val accommodationId: String?,
    val email: String,
    val active: Boolean,
    /** Display name the identity context keeps for the account (Admin, Owner, Staff); null when it keeps none. */
    val name: String? = null,
    val phone: String? = null,
)
