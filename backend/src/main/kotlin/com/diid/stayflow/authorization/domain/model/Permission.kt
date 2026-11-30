package com.diid.stayflow.authorization.domain.model

data class Permission(
    val code: String,
    val domainCode: String,
    val name: String,
    val description: String?,
    val staffAssignable: Boolean,
    val active: Boolean,
    val requiresWorkShift: Boolean = false,
)
