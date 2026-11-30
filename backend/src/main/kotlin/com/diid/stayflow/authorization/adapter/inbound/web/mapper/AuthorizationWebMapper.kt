package com.diid.stayflow.authorization.adapter.inbound.web.mapper

import com.diid.stayflow.authorization.adapter.inbound.web.request.DelegationChangeRequest
import com.diid.stayflow.authorization.adapter.inbound.web.request.PermissionChangeRequest
import com.diid.stayflow.authorization.adapter.inbound.web.request.RoleChangeRequest
import com.diid.stayflow.authorization.adapter.inbound.web.response.AccessChangePageResponse
import com.diid.stayflow.authorization.adapter.inbound.web.response.AccessChangeResponse
import com.diid.stayflow.authorization.adapter.inbound.web.response.AuthorizationChallengeResponse
import com.diid.stayflow.authorization.adapter.inbound.web.response.MyAccessResponse
import com.diid.stayflow.authorization.adapter.inbound.web.response.PermissionResponse
import com.diid.stayflow.authorization.adapter.inbound.web.response.RoleTemplateResponse
import com.diid.stayflow.authorization.adapter.inbound.web.response.StaffAccessResponse
import com.diid.stayflow.authorization.application.command.ChangeStaffAccessCommand
import com.diid.stayflow.authorization.application.port.outbound.ActionChallengeResult
import com.diid.stayflow.authorization.application.port.outbound.ActionProof
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.result.AccessChangePageResult
import com.diid.stayflow.authorization.application.result.MyAccessResult
import com.diid.stayflow.authorization.application.result.PermissionResult
import com.diid.stayflow.authorization.application.result.RoleTemplateResult
import com.diid.stayflow.authorization.application.result.StaffAccessResult
import com.diid.stayflow.authorization.domain.model.AuthorizationActor

class AuthorizationWebMapper {
    fun actor(actor: AuthorizationActor) = AuthorizationActorContext(actor.type.name, actor.id, actor.accommodationId)

    fun command(
        actor: AuthorizationActor,
        accommodationId: String,
        staffId: String,
        request: PermissionChangeRequest,
    ) = command(actor, accommodationId, staffId, request.permissionCodes, request.expectedRevision, request.challengeId, request.code)

    fun command(
        actor: AuthorizationActor,
        accommodationId: String,
        staffId: String,
        request: RoleChangeRequest,
    ) = command(actor, accommodationId, staffId, request.roleCodes, request.expectedRevision, request.challengeId, request.code)

    fun command(
        actor: AuthorizationActor,
        accommodationId: String,
        staffId: String,
        request: DelegationChangeRequest,
    ) = command(
        actor,
        accommodationId,
        staffId,
        request.delegatablePermissionCodes,
        request.expectedRevision,
        request.challengeId,
        request.code,
    )

    private fun command(
        actor: AuthorizationActor,
        scope: String,
        staff: String,
        codes: Set<String>,
        revision: Long,
        challengeId: String?,
        code: String?,
    ) = ChangeStaffAccessCommand(
        actor,
        scope,
        staff,
        codes,
        revision,
        if (challengeId !=
            null &&
            code != null
        ) {
            ActionProof(challengeId, code)
        } else {
            null
        },
    )

    fun permission(result: PermissionResult) =
        PermissionResponse(result.code, result.domainCode, result.name, result.description, result.staffAssignable, result.active)

    fun role(result: RoleTemplateResult) =
        RoleTemplateResponse(result.code, result.name, result.description, result.active, result.permissionCodes)

    fun access(result: StaffAccessResult) =
        StaffAccessResponse(
            result.staffId,
            result.accommodationId,
            result.revision,
            result.roleCodes,
            result.permissionCodes,
            result.delegatablePermissionCodes,
        )

    fun mine(result: MyAccessResult) =
        MyAccessResponse(
            result.type,
            result.id,
            result.accommodationId,
            result.revision,
            result.roleCodes,
            result.permissionCodes,
            result.delegatablePermissionCodes,
            result.requiresWorkShiftCodes,
            result.subscriptionState,
        )

    fun challenge(result: ActionChallengeResult) = AuthorizationChallengeResponse(result.challengeId)

    fun history(result: AccessChangePageResult) =
        AccessChangePageResponse(
            result.items.map {
                AccessChangeResponse(
                    it.id,
                    it.accommodationId,
                    it.targetStaffId,
                    it.actorType,
                    it.actorId,
                    it.action,
                    it.beforeState,
                    it.afterState,
                    it.revision,
                    it.occurredAt,
                )
            },
            result.nextCursor,
        )
}
