package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.inbound.ListActiveAdminContactsUseCase
import com.diid.stayflow.authentication.application.result.AdminContactResult
import com.diid.stayflow.authentication.domain.port.outbound.AdminAccountDirectory

class ListActiveAdminContactsService(
    private val admins: AdminAccountDirectory,
    private val work: AuthenticationTransaction,
) : ListActiveAdminContactsUseCase {
    override fun execute() = work.execute { admins.activeContacts().map { AdminContactResult(it.id, it.name, it.email) } }
}
