package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.query.CheckinLinkQuery
import com.diid.stayflow.guest.application.result.CheckinLinkResult

/** Staff read of the accommodation's pre-check-in link, to share with guests before arrival. */
fun interface ReadCheckinLinkUseCase {
    fun execute(query: CheckinLinkQuery): CheckinLinkResult
}
