package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.result.AdminContactResult

/** The name and email of every Admin account that may sign in now. */
interface ListActiveAdminContactsUseCase {
    fun execute(): List<AdminContactResult>
}
