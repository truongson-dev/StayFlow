package com.diid.stayflow.authentication.application.port.outbound

/**
 * The infrastructure transaction boundary: normal completion commits and unexpected failures roll back.
 * AuthenticationTransaction separately handles state that must survive an authentication rejection.
 */
interface IdentityUnitOfWork {
    fun <T> execute(block: () -> T): T
}
