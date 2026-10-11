package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.query.PmsSyncStatusQuery
import com.diid.stayflow.property.application.result.PmsSyncStatusResult

/** The hotel's last whole catalog import from its external PMS, readable by whoever may read the hotel. */
fun interface ReadPmsSyncStatusUseCase {
    fun execute(query: PmsSyncStatusQuery): PmsSyncStatusResult
}
