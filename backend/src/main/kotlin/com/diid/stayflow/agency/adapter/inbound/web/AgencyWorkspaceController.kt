package com.diid.stayflow.agency.adapter.inbound.web

import com.diid.stayflow.agency.adapter.inbound.web.mapper.AgencyWorkspaceWebMapper
import com.diid.stayflow.agency.adapter.inbound.web.request.ChangeAgencyRoleRequest
import com.diid.stayflow.agency.application.command.ChangeAgencyMemberCommand
import com.diid.stayflow.agency.application.port.inbound.ChangeAgencyMemberUseCase
import com.diid.stayflow.agency.application.port.inbound.ReadAgencyWorkspaceUseCase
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
@RequestMapping("/api/agency/workspace")
class AgencyWorkspaceController(
    private val read: ReadAgencyWorkspaceUseCase,
    private val create: com.diid.stayflow.agency.application.port.inbound.CreateAgencyMemberUseCase,
    private val manage: com.diid.stayflow.agency.application.port.inbound.ManageAgencyMemberAccountUseCase,
    private val change: ChangeAgencyMemberUseCase,
    private val mapper: AgencyWorkspaceWebMapper,
) {
    @GetMapping fun read() = mapper.response(read.execute())

    @PostMapping("/members")
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @Valid @RequestBody input: com.diid.stayflow.agency.adapter.inbound.web.request.CreateAgencyMemberRequest,
    ) = mapper.member(
        create.execute(
            com.diid.stayflow.agency.application.command.CreateAgencyMemberCommand(
                input.name,
                input.email,
                input.password,
                input.role,
                input.phone,
            ),
        ),
    )

    @PutMapping("/members/{id}")
    fun update(
        @PathVariable id: String,
        @Valid @RequestBody input: com.diid.stayflow.agency.adapter.inbound.web.request.UpdateAgencyMemberRequest,
    ) = mapper.member(
        manage.update(
            com.diid.stayflow.agency.application.command.UpdateAgencyMemberCommand(
                id,
                input.name,
                input.email,
                input.phone,
                input.expectedUpdatedAt,
            ),
        ),
    )

    @PutMapping("/members/{id}/status")
    fun status(
        @PathVariable id: String,
        @Valid @RequestBody input: com.diid.stayflow.agency.adapter.inbound.web.request.ChangeAgencyMemberStatusRequest,
    ) = mapper.member(
        manage.status(
            com.diid.stayflow.agency.application.command.ChangeAgencyMemberStatusCommand(
                id,
                input.active,
                input.expectedUpdatedAt,
            ),
        ),
    )

    @PutMapping("/members/{id}/role")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun role(
        @PathVariable id: String,
        @Valid @RequestBody input: ChangeAgencyRoleRequest,
    ) = change.execute(ChangeAgencyMemberCommand(id, input.role, input.expectedRole))

    @PostMapping("/members/{id}/end")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun end(
        @PathVariable id: String,
        @RequestParam(required = false) expectedRole: String?,
    ) = change.execute(ChangeAgencyMemberCommand(id, "END", expectedRole))
}
