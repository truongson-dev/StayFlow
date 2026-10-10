package com.diid.stayflow.authentication.application.query

data class ReadActorContextQuery(
    val type: String,
    val id: String,
    val accommodationId: String?,
    val lock: Boolean = false,
)
