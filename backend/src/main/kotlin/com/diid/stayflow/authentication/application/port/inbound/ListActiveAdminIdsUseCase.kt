package com.diid.stayflow.authentication.application.port.inbound

/** Ids of the Admin accounts that may sign in now. */
interface ListActiveAdminIdsUseCase {
    fun execute(): Set<String>
}
