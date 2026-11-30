package com.diid.stayflow.authorization.application.port.inbound
import com.diid.stayflow.authorization.application.command.ChangeAdminAccessCommand
import com.diid.stayflow.authorization.application.result.AdminAccountAccessResult

interface GrantAdminPermissionsUseCase {
    fun execute(command: ChangeAdminAccessCommand): AdminAccountAccessResult
}
