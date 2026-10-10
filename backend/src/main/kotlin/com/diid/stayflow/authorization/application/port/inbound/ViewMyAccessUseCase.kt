package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.query.ViewMyAccessQuery
import com.diid.stayflow.authorization.application.result.MyAccessResult

fun interface ViewMyAccessUseCase {
    fun execute(query: ViewMyAccessQuery): MyAccessResult
}
