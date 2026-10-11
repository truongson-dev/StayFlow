package com.diid.stayflow.guest.adapter.inbound.web.response

import java.time.Instant

data class CheckinHandoffResponse(
    val id: String,
    val accommodationId: String,
    val groupId: String,
    val code: String,
    val createdAt: Instant,
)
