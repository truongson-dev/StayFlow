package com.diid.stayflow.authentication.application.result

data class OwnerAccountStatusResult(
    val ownerId: String,
    val active: Boolean,
)
