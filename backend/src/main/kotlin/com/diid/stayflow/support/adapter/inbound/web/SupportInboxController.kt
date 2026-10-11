package com.diid.stayflow.support.adapter.inbound.web

import com.diid.stayflow.support.adapter.inbound.web.mapper.SupportWebMapper
import com.diid.stayflow.support.application.port.inbound.CountOpenSupportTicketsUseCase
import com.diid.stayflow.support.application.port.inbound.ListSupportInboxUseCase
import com.diid.stayflow.support.application.query.CountOpenSupportTicketsQuery
import com.diid.stayflow.support.application.query.ListSupportInboxQuery
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/support/tickets")
class SupportInboxController(
    private val list: ListSupportInboxUseCase,
    private val count: CountOpenSupportTicketsUseCase,
    private val mapper: SupportWebMapper,
) {
    @GetMapping fun list(
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
        @RequestParam(required = false) handlingParty: String?,
    ) = mapper.tickets(list.execute(ListSupportInboxQuery(page, size, handlingParty)))

    @GetMapping("/open-count")
    fun openCount(
        @RequestParam(required = false) handlingParty: String?,
        @RequestParam(required = false) accommodationId: String?,
    ) = mapper.openCount(count.execute(CountOpenSupportTicketsQuery(handlingParty, accommodationId)))
}
