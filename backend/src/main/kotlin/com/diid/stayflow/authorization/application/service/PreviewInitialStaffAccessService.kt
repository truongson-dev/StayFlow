package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.PreviewInitialStaffAccessUseCase
import com.diid.stayflow.authorization.application.query.PreviewInitialStaffAccessQuery
import com.diid.stayflow.authorization.application.result.InitialStaffAccessException
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure

class PreviewInitialStaffAccessService(
    private val workflow: InitialStaffAccessWorkflow,
) : PreviewInitialStaffAccessUseCase {
    override fun execute(query: PreviewInitialStaffAccessQuery) =
        try {
            workflow.preview(query)
        } catch (failure: AuthorizationFailure) {
            throw InitialStaffAccessException(failure.code, failure.kind.name)
        }
}
