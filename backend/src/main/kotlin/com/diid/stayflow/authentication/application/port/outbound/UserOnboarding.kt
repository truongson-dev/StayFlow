package com.diid.stayflow.authentication.application.port.outbound

import java.time.Instant

/** Identity is derived from the authenticated session, never supplied by a client. */
interface UserOnboarding {
    fun seen(
        subjectType: String,
        subjectId: String,
        platform: String,
    ): Boolean

    fun finish(
        subjectType: String,
        subjectId: String,
        platform: String,
        outcome: String,
        at: Instant,
    )
}
