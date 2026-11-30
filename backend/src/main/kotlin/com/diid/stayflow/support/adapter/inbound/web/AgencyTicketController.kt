package com.diid.stayflow.support.adapter.inbound.web

import com.diid.stayflow.support.adapter.inbound.web.mapper.SupportWebMapper
import com.diid.stayflow.support.adapter.inbound.web.request.OpenSupportTicketRequest
import com.diid.stayflow.support.adapter.inbound.web.request.ReplySupportTicketRequest
import com.diid.stayflow.support.adapter.inbound.web.request.SupportTicketStatusRequest
import com.diid.stayflow.support.application.command.ChangeSupportTicketStatusCommand
import com.diid.stayflow.support.application.command.OpenAgencyTicketCommand
import com.diid.stayflow.support.application.command.ReplySupportTicketCommand
import com.diid.stayflow.support.application.port.inbound.ChangeSupportTicketStatusUseCase
import com.diid.stayflow.support.application.port.inbound.ListAgencyTicketsUseCase
import com.diid.stayflow.support.application.port.inbound.ListSupportMessagesUseCase
import com.diid.stayflow.support.application.port.inbound.OpenAgencyTicketUseCase
import com.diid.stayflow.support.application.port.inbound.ReadSupportTicketUseCase
import com.diid.stayflow.support.application.port.inbound.ReplySupportTicketUseCase
import com.diid.stayflow.support.application.query.ListAgencyTicketsQuery
import com.diid.stayflow.support.application.query.ListSupportMessagesQuery
import com.diid.stayflow.support.application.query.ReadSupportTicketQuery
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

/** Tickets an Agency raises about itself to Admin; they belong to no accommodation and cannot be transferred. */
@RestController
@RequestMapping("/api/support/agency-tickets")
class AgencyTicketController(
    private val open: OpenAgencyTicketUseCase,
    private val list: ListAgencyTicketsUseCase,
    private val read: ReadSupportTicketUseCase,
    private val messages: ListSupportMessagesUseCase,
    private val reply: ReplySupportTicketUseCase,
    private val status: ChangeSupportTicketStatusUseCase,
    private val mapper: SupportWebMapper,
) {
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun open(
        @Valid @RequestBody input: OpenSupportTicketRequest,
    ) = mapper.ticket(open.execute(OpenAgencyTicketCommand(input.category, input.content)))

    @GetMapping fun list(
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = mapper.tickets(list.execute(ListAgencyTicketsQuery(page, size)))

    @GetMapping("/{id}")
    fun read(
        @PathVariable id: String,
    ) = mapper.ticket(read.execute(ReadSupportTicketQuery(null, id)))

    @GetMapping("/{id}/messages")
    fun messages(
        @PathVariable id: String,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
        @RequestParam(defaultValue = "false") internal: Boolean,
    ) = mapper.messages(messages.execute(ListSupportMessagesQuery(null, id, page, size, internal)))

    @PostMapping("/{id}/messages")
    @ResponseStatus(HttpStatus.CREATED)
    fun reply(
        @PathVariable id: String,
        @Valid @RequestBody input: ReplySupportTicketRequest,
    ) = mapper.message(reply.execute(ReplySupportTicketCommand(null, id, input.content, input.internal)))

    @PutMapping("/{id}/status")
    fun status(
        @PathVariable id: String,
        @Valid @RequestBody input: SupportTicketStatusRequest,
    ) = mapper.ticket(status.execute(ChangeSupportTicketStatusCommand(null, id, input.status)))
}
