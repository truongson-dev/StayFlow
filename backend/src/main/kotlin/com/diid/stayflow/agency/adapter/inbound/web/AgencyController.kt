package com.diid.stayflow.agency.adapter.inbound.web

import com.diid.stayflow.agency.adapter.inbound.web.mapper.AgencyWebMapper
import com.diid.stayflow.agency.adapter.inbound.web.request.AgencyStatusRequest
import com.diid.stayflow.agency.adapter.inbound.web.request.CreateAgencyRequest
import com.diid.stayflow.agency.adapter.inbound.web.request.UpdateAgencyRequest
import com.diid.stayflow.agency.application.command.ChangeAgencyStatusCommand
import com.diid.stayflow.agency.application.command.CreateAgencyCommand
import com.diid.stayflow.agency.application.command.UpdateAgencyCommand
import com.diid.stayflow.agency.application.port.inbound.ChangeAgencyStatusUseCase
import com.diid.stayflow.agency.application.port.inbound.CreateAgencyUseCase
import com.diid.stayflow.agency.application.port.inbound.ListAgenciesUseCase
import com.diid.stayflow.agency.application.port.inbound.ReadAgencyUseCase
import com.diid.stayflow.agency.application.port.inbound.UpdateAgencyUseCase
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
@RequestMapping("/api/agency/organizations")
class AgencyController(
    private val create: CreateAgencyUseCase,
    private val update: UpdateAgencyUseCase,
    private val status: ChangeAgencyStatusUseCase,
    private val read: ReadAgencyUseCase,
    private val list: ListAgenciesUseCase,
    private val mapper: AgencyWebMapper,
    private val members: com.diid.stayflow.agency.application.port.inbound.ListAgencyMembersUseCase,
    private val workspaceMapper: com.diid.stayflow.agency.adapter.inbound.web.mapper.AgencyWorkspaceWebMapper,
) {
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @Valid @RequestBody input: CreateAgencyRequest,
    ) = mapper.response(create.execute(CreateAgencyCommand(input.name, input.email, input.phone, input.password)))

    @PutMapping("/{id}")
    fun update(
        @PathVariable id: String,
        @Valid @RequestBody input: UpdateAgencyRequest,
    ) = mapper.response(update.execute(UpdateAgencyCommand(id, input.name, input.email, input.phone)))

    @PutMapping("/{id}/status")
    fun status(
        @PathVariable id: String,
        @Valid @RequestBody input: AgencyStatusRequest,
    ) = mapper.response(status.execute(ChangeAgencyStatusCommand(id, requireNotNull(input.active), input.transferToAgencyId)))

    @GetMapping("/{id}/members")
    fun members(
        @PathVariable id: String,
    ) = members.execute(id).map(workspaceMapper::member)

    @GetMapping("/{id}")
    fun read(
        @PathVariable id: String,
    ) = mapper.response(read.execute(id))

    @GetMapping fun list(
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = mapper.page(list.execute(page, size))
}
