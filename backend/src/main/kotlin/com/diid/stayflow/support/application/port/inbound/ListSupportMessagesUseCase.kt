package com.diid.stayflow.support.application.port.inbound

import com.diid.stayflow.support.application.query.ListSupportMessagesQuery
import com.diid.stayflow.support.application.result.SupportMessageResult
import com.diid.stayflow.support.application.result.SupportPage

interface ListSupportMessagesUseCase {
    fun execute(input: ListSupportMessagesQuery): SupportPage<SupportMessageResult>
}
