package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.query.ViewChangesQuery
import com.diid.stayflow.authorization.application.result.AccessChangePageResult

fun interface ViewAccessChangesUseCase {
    fun execute(query: ViewChangesQuery): AccessChangePageResult
}
