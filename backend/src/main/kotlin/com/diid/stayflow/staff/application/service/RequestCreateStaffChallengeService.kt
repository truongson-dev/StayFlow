package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.command.CreateStaffCommand
import com.diid.stayflow.staff.application.port.inbound.RequestCreateStaffChallengeUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffActionVerification
import com.diid.stayflow.staff.application.port.outbound.StaffAuthorization
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.application.result.StaffChallengeResult
import com.diid.stayflow.staff.domain.exception.invalid

class RequestCreateStaffChallengeService(
    private val work: StaffUnitOfWork,
    private val access: StaffAccess,
    private val authorization: StaffAuthorization,
    private val verification: StaffActionVerification,
    private val material: StaffCreateMaterial,
) : RequestCreateStaffChallengeUseCase {
    override fun execute(input: CreateStaffCommand) =
        work.execute {
            material.validate(input)
            val actor = access.actor()
            access.lock(actor)
            access.require(actor, input.accommodationId, "staff.account.create")
            val initial = authorization.preview(input.accommodationId, input.roleCode)
            if ("manager" !in initial.roleCodes) invalid("Action verification is only required when creating a manager")
            StaffChallengeResult(verification.request(actor, material.bind(input, initial)))
        }
}
