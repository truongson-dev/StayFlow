package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.InitializeAdminAccessUseCase
import com.diid.stayflow.authorization.application.query.InitializeAdminAccessQuery
import com.diid.stayflow.authorization.domain.model.AdminActor
import com.diid.stayflow.authorization.domain.model.AdminActorType

class InitializeAdminAccessService(
    private val flow: AdminAccessWorkflow,
) : InitializeAdminAccessUseCase {
    override fun execute(query: InitializeAdminAccessQuery) {
        flow.work.execute { flow.actor(AdminActor(AdminActorType.valueOf(query.type), query.id)) }
    }
}
