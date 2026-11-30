package com.diid.stayflow.authorization.domain.model

/** Authorization's view of scope, independent of Property lifecycle names and storage fields. */
data class AuthorizationPropertyContext(
    val id: String,
    val ownerId: String,
    val availableToStaff: Boolean,
    val visible: Boolean,
)
