package com.diid.stayflow.task.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.port.inbound.ReadStaffAccessBatchUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeActionQuery
import com.diid.stayflow.task.application.port.outbound.TaskAuthorization
import com.diid.stayflow.task.domain.model.TaskActor
import com.diid.stayflow.task.domain.model.TaskStaffAccess

class AuthorizationTaskAdapter(
    private val authorize: AuthorizeActionUseCase,
    private val snapshots: ReadStaffAccessBatchUseCase,
) : TaskAuthorization {
    override fun require(
        actor: TaskActor,
        scope: String,
        permission: String,
    ) {
        val result =
            taskContext {
                authorize.execute(
                    AuthorizeActionQuery(AuthorizationActorContext(actor.type, actor.id, actor.accommodationId), permission, scope),
                )
            }
        if (result.allowed) return
        result.actionRequirementCode?.let { code ->
            throw com.diid.stayflow.task.domain.exception.TaskFailure(
                code,
                com.diid.stayflow.task.domain.exception.TaskFailureKind.FORBIDDEN,
                "An action prerequisite is not satisfied",
                result.actionRequirementParams,
            )
        }
        com.diid.stayflow.task.domain.exception
            .forbidden()
    }

    override fun allowed(
        actor: TaskActor,
        scope: String,
        permission: String,
    ) = taskContext {
        authorize
            .execute(
                AuthorizeActionQuery(AuthorizationActorContext(actor.type, actor.id, actor.accommodationId), permission, scope),
            ).allowed
    }

    override fun access(
        scope: String,
        staffIds: Set<String>,
    ) = taskContext {
        snapshots.execute(scope, staffIds).associate {
            it.staffId to
                TaskStaffAccess(it.roleCodes, it.permissionCodes)
        }
    }
}
