package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.query.PmsHoldsQuery
import com.diid.stayflow.property.application.result.PmsHoldsResult

/** What StayFlow still holds that blocks leaving native mode, readable by whoever may switch the PMS mode. */
fun interface ReadPmsHoldsUseCase {
    fun execute(query: PmsHoldsQuery): PmsHoldsResult
}
