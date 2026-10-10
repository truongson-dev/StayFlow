package com.diid.stayflow.staff.application.command

import java.time.Instant

/** [expectedEndAt] is the end the client last saw; a retry after the extension landed is then rejected as stale. */
data class ExtendCurrentWorkShiftCommand(
    val accommodationId: String,
    val minutes: Int,
    val expectedEndAt: Instant,
)
