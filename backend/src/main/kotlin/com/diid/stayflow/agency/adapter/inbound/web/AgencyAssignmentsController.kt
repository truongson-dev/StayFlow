package com.diid.stayflow.agency.adapter.inbound.web

import com.diid.stayflow.agency.adapter.inbound.web.request.AssignAgencyClientRequest
import com.diid.stayflow.agency.adapter.inbound.web.response.AgencyClientAssignmentResponse
import com.diid.stayflow.agency.application.command.AssignAgencyClientCommand
import com.diid.stayflow.agency.application.port.inbound.ManageAgencyAssignmentsUseCase
import com.diid.stayflow.agency.application.result.AgencyClientAssignmentResult
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/agency/workspace/assignments")
class AgencyAssignmentsController(
    private val useCase: ManageAgencyAssignmentsUseCase,
) {
    @GetMapping fun list(
        @RequestParam kind: String,
        @RequestParam targetId: String,
    ) = useCase.list(kind, targetId).map(::response)

    @PutMapping fun assign(
        @RequestBody input: AssignAgencyClientRequest,
    ) = useCase
        .assign(
            AssignAgencyClientCommand(input.kind, input.targetId, input.responsibility, input.membershipId, input.expectedAssignmentId),
        ).map(::response)

    private fun response(value: AgencyClientAssignmentResult) =
        AgencyClientAssignmentResponse(
            value.id,
            value.membershipId,
            value.accountId,
            value.name,
            value.responsibility,
            value.startsAt,
        )
}
