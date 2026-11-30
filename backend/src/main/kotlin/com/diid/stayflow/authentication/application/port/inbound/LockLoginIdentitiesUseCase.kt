package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.command.LockLoginIdentitiesCommand
import com.diid.stayflow.authentication.application.result.LockLoginIdentitiesResult

/** Joins the caller's transaction; all locks remain held until that transaction ends. */
fun interface LockLoginIdentitiesUseCase {
    fun execute(command: LockLoginIdentitiesCommand): LockLoginIdentitiesResult
}
