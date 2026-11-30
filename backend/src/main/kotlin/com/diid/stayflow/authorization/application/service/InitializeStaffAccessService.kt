package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.command.InitializeStaffAccessCommand
import com.diid.stayflow.authorization.application.port.inbound.InitializeStaffAccessUseCase
import com.diid.stayflow.authorization.application.result.InitialStaffAccessException
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure

class InitializeStaffAccessService(
    private val workflow: InitialStaffAccessWorkflow,
) : InitializeStaffAccessUseCase {
    override fun execute(command: InitializeStaffAccessCommand) =
        try {
            workflow.initialize(command)
        } catch (failure: AuthorizationFailure) {
            throw InitialStaffAccessException(failure.code, failure.kind.name)
        }
}
