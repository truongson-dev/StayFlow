package com.diid.stayflow.staff.application.port.inbound

import com.diid.stayflow.staff.application.query.ReadMyWorkShiftQuery
import com.diid.stayflow.staff.application.result.MyWorkShiftResult

fun interface ReadMyWorkShiftUseCase {
    fun execute(query: ReadMyWorkShiftQuery): MyWorkShiftResult
}
