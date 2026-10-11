package com.diid.stayflow.guest.application.port.inbound

import com.diid.stayflow.guest.application.query.CheckinGroupCodeQuery
import com.diid.stayflow.guest.application.result.ReceptionCheckinGroupResult

/** Staff lookup of a self-declared group by the code in its QR. */
fun interface ReadCheckinGroupUseCase {
    fun execute(query: CheckinGroupCodeQuery): ReceptionCheckinGroupResult
}
