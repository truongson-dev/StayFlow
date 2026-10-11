package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.query.RecognizeGuestQuery

/** System port: the profile an earlier stay with the same document was linked to, if any. */
fun interface RecognizeReturningGuestUseCase {
    fun execute(query: RecognizeGuestQuery): String?
}
