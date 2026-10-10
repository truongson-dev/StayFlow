package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.query.InitializeAdminAccessQuery

interface InitializeAdminAccessUseCase {
    fun execute(query: InitializeAdminAccessQuery)
}
