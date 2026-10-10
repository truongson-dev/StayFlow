package com.diid.stayflow.authorization.application.port.outbound

interface AuthorizationUnitOfWork {
    fun <T> execute(block: () -> T): T
}
