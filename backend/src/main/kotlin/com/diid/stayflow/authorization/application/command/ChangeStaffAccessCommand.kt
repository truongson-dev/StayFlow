package com.diid.stayflow.authorization.application.command

import com.diid.stayflow.authorization.application.port.outbound.ActionProof
import com.diid.stayflow.authorization.domain.model.AuthorizationActor

data class ChangeStaffAccessCommand(
    val actor: AuthorizationActor,
    val accommodationId: String,
    val staffId: String,
    val codes: Set<String>,
    val expectedRevision: Long,
    val proof: ActionProof? = null,
)
