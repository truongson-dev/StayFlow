package com.diid.stayflow.guest.application.result

import java.time.Instant

/** Only a reference crosses devices; the receiving receptionist reads the group under their own permissions. */
data class CheckinHandoffResult(
    val id: String,
    val accommodationId: String,
    val groupId: String,
    val code: String,
    val createdAt: Instant,
)
