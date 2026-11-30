package com.diid.stayflow.support.adapter.inbound.web

import com.diid.stayflow.support.adapter.inbound.web.mapper.SupportWebMapper
import com.diid.stayflow.support.adapter.inbound.web.request.OpenSupportTicketRequest
import com.diid.stayflow.support.adapter.inbound.web.request.ReplySupportTicketRequest
import com.diid.stayflow.support.adapter.inbound.web.request.SupportTicketStatusRequest
import com.diid.stayflow.support.adapter.inbound.web.request.TransferSupportTicketRequest
import com.diid.stayflow.support.application.command.ChangeSupportTicketStatusCommand
import com.diid.stayflow.support.application.command.OpenSupportTicketCommand
import com.diid.stayflow.support.application.command.ReplySupportTicketCommand
import com.diid.stayflow.support.application.command.TransferSupportTicketCommand
import com.diid.stayflow.support.application.port.inbound.ChangeSupportTicketStatusUseCase
import com.diid.stayflow.support.application.port.inbound.ListSupportMessagesUseCase
import com.diid.stayflow.support.application.port.inbound.ListSupportTicketsUseCase
import com.diid.stayflow.support.application.port.inbound.OpenSupportTicketUseCase
import com.diid.stayflow.support.application.port.inbound.ReadSupportTicketUseCase
import com.diid.stayflow.support.application.port.inbound.ReplySupportTicketUseCase
import com.diid.stayflow.support.application.port.inbound.TransferSupportTicketUseCase
import com.diid.stayflow.support.application.query.ListSupportMessagesQuery
import com.diid.stayflow.support.application.query.ListSupportTicketsQuery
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

@RestController
@RequestMapping("/api/support/accommodations/{accommodationId}/tickets")
class SupportController(
    private val open: OpenSupportTicketUseCase,
    private val read: ReadSupportTicketUseCase,
    private val list: ListSupportTicketsUseCase,
    private val messages: ListSupportMessagesUseCase,
    private val reply: ReplySupportTicketUseCase,
    private val status: ChangeSupportTicketStatusUseCase,
    private val transfer: TransferSupportTicketUseCase,
    private val mapper: SupportWebMapper,
) {
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun open(
        @PathVariable accommodationId: String,
        @Valid @RequestBody input: OpenSupportTicketRequest,
    ) = mapper.ticket(open.execute(OpenSupportTicketCommand(accommodationId, input.category, input.content)))

    @GetMapping fun list(
        @PathVariable accommodationId: String,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = mapper.tickets(list.execute(ListSupportTicketsQuery(accommodationId, page, size)))

    @GetMapping("/{id}")
    fun read(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = mapper.ticket(read.execute(ReadSupportTicketQuery(accommodationId, id)))

    @GetMapping("/{id}/messages")
    fun messages(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
        @RequestParam(defaultValue = "false") internal: Boolean,
    ) = mapper.messages(messages.execute(ListSupportMessagesQuery(accommodationId, id, page, size, internal)))

    @PostMapping("/{id}/messages")
    @ResponseStatus(HttpStatus.CREATED)
    fun reply(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @Valid @RequestBody input: ReplySupportTicketRequest,
    ) = mapper.message(reply.execute(ReplySupportTicketCommand(accommodationId, id, input.content, input.internal)))

    @PutMapping("/{id}/status")
    fun status(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @Valid @RequestBody input: SupportTicketStatusRequest,
    ) = mapper.ticket(status.execute(ChangeSupportTicketStatusCommand(accommodationId, id, input.status)))

    @PutMapping("/{id}/handling-party")
    fun transfer(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @Valid @RequestBody input: TransferSupportTicketRequest,
    ) = mapper.ticket(transfer.execute(TransferSupportTicketCommand(accommodationId, id, input.handlingParty)))
}
