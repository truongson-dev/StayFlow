package com.diid.stayflow.authentication.application.port.inbound

import java.time.Instant

/** When the caller signed in for the session behind their access token; refreshing tokens does not move it. */
fun interface ReadSignInTimeUseCase {
    fun execute(sessionId: String): Instant?
}
