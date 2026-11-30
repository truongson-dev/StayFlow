package com.diid.stayflow.task.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.task.application.port.outbound.TaskIdentity
import com.diid.stayflow.task.application.result.TaskOperationException
import com.diid.stayflow.task.application.result.TaskOperationFailureKind
import com.diid.stayflow.task.domain.model.TaskActor

class AuthenticationTaskIdentityAdapter(
    private val identities: ReadCurrentIdentityUseCase,
) : TaskIdentity {
    override fun current(): TaskActor {
        val actor =
            identities.execute()
                ?: throw TaskOperationException(
                    "TASK_UNAUTHENTICATED",
                    TaskOperationFailureKind.UNAUTHENTICATED,
                    "Authentication is required",
                )
        return TaskActor(actor.type, actor.id, actor.accommodationId)
    }
}
