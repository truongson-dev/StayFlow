package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.inbound.ListActiveAdminIdsUseCase
import com.diid.stayflow.authentication.domain.port.outbound.AdminAccountDirectory

class ListActiveAdminIdsService(
    private val admins: AdminAccountDirectory,
    private val work: AuthenticationTransaction,
) : ListActiveAdminIdsUseCase {
    override fun execute() = work.execute { admins.activeIds() }
}
