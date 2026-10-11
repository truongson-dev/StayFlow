package com.diid.stayflow.authorization.domain.model

data class RoleTemplate(
    val code: String,
    val name: String,
    val description: String?,
    val active: Boolean,
    val permissionCodes: Set<String>,
)
