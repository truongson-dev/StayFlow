package com.diid.stayflow.staff.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.command.InitializeStaffAccessCommand
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.port.inbound.InitializeStaffAccessUseCase
import com.diid.stayflow.authorization.application.port.inbound.PreviewInitialStaffAccessUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.authorization.application.query.PreviewInitialStaffAccessQuery
import com.diid.stayflow.authorization.application.result.InitialStaffAccessException
import com.diid.stayflow.staff.application.port.outbound.InitialStaffAccess
import com.diid.stayflow.staff.application.port.outbound.StaffActor
import com.diid.stayflow.staff.application.port.outbound.StaffAuthorization
import com.diid.stayflow.staff.domain.exception.StaffFailure
import com.diid.stayflow.staff.domain.exception.StaffFailureKind

class AuthorizationStaffAdapter(
    private val authorize: AuthorizeActionUseCase,
    private val preview: PreviewInitialStaffAccessUseCase,
    private val initialize: InitializeStaffAccessUseCase,
) : StaffAuthorization {
    override fun require(
        actor: StaffActor,
        scope: String,
        permission: String,
        lock: Boolean,
    ) {
        val result =
            authorize.execute(
                AuthorizeActionQuery(AuthorizationActorContext(actor.type, actor.id, actor.accommodationId), permission, scope, lock),
            )
        if (!result.allowed) {
            throw StaffFailure(
                result.actionRequirementCode ?: "STAFF_ACCESS_DENIED",
                kind(result.failureKind),
                "Operation is not permitted",
                result.actionRequirementParams,
            )
        }
    }

    override fun preview(
        scope: String,
        roleCode: String,
    ): InitialStaffAccess =
        translate {
            preview
                .execute(
                    PreviewInitialStaffAccessQuery(scope, roleCode),
                ).let { InitialStaffAccess(it.roleCodes, it.permissionCodes, it.snapshot) }
        }

    override fun initialize(
        scope: String,
        staffId: String,
        roleCode: String,
        snapshot: String,
    ) {
        translate { initialize.execute(InitializeStaffAccessCommand(scope, staffId, roleCode, snapshot)) }
    }

    private fun <T> translate(block: () -> T): T =
        try {
            block()
        } catch (e: InitialStaffAccessException) {
            throw StaffFailure("STAFF_INITIAL_ACCESS_FAILED", kind(e.kind), "Initial access could not be assigned")
        }

    private fun kind(code: String?) =
        when (code) {
            "UNAUTHENTICATED" -> StaffFailureKind.UNAUTHENTICATED
            "NOT_FOUND" -> StaffFailureKind.NOT_FOUND
            "INVALID_INPUT" -> StaffFailureKind.INVALID_INPUT
            "CONFLICT" -> StaffFailureKind.CONFLICT
            "UNAVAILABLE" -> StaffFailureKind.UNAVAILABLE
            else -> StaffFailureKind.FORBIDDEN
        }
}
