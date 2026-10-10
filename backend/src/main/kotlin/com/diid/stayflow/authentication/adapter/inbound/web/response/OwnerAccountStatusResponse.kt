package com.diid.stayflow.authentication.adapter.inbound.web.response

data class OwnerAccountStatusResponse(
    val ownerId: String,
    val active: Boolean,
)
