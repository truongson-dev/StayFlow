package com.diid.stayflow.authorization.adapter.inbound.web.mapper
import com.diid.stayflow.authorization.adapter.inbound.web.request.AdminPermissionChangeRequest
import com.diid.stayflow.authorization.adapter.inbound.web.request.AdminTemplateRequest
import com.diid.stayflow.authorization.adapter.inbound.web.response.AdminAccessChangeResponse
import com.diid.stayflow.authorization.adapter.inbound.web.response.AdminAccountAccessResponse
import com.diid.stayflow.authorization.adapter.inbound.web.response.AdminPageResponse
import com.diid.stayflow.authorization.adapter.inbound.web.response.AdminPermissionResponse
import com.diid.stayflow.authorization.adapter.inbound.web.response.AdminTemplateResponse
import com.diid.stayflow.authorization.application.command.ChangeAdminAccessCommand
import com.diid.stayflow.authorization.application.command.SaveAdminTemplateCommand
import com.diid.stayflow.authorization.application.result.AdminAccessChangeResult
import com.diid.stayflow.authorization.application.result.AdminAccountAccessResult
import com.diid.stayflow.authorization.application.result.AdminPageResult
import com.diid.stayflow.authorization.application.result.AdminPermissionResult
import com.diid.stayflow.authorization.application.result.AdminTemplateResult

class AdminAccessWebMapper {
    fun permission(r: AdminPermissionResult) = AdminPermissionResponse(r.code, r.domainCode, r.name, r.description, r.active)

    fun access(r: AdminAccountAccessResult) =
        AdminAccountAccessResponse(r.accountId, r.identityId, r.type, r.email, r.active, r.revision, r.permissionCodes, r.name)

    fun template(r: AdminTemplateResult) = AdminTemplateResponse(r.code, r.name, r.description, r.active, r.permissionCodes, r.revision)

    fun change(r: AdminAccessChangeResult) =
        AdminAccessChangeResponse(r.id, r.actorAccountId, r.targetAccountId, r.action, r.before, r.after, r.revision, r.occurredAt)

    fun command(
        id: String,
        r: AdminPermissionChangeRequest,
    ) = ChangeAdminAccessCommand(id, r.expectedRevision, r.permissionCodes)

    fun command(
        code: String,
        r: AdminTemplateRequest,
    ) = SaveAdminTemplateCommand(code, r.name, r.description, r.active, r.permissionCodes, r.expectedRevision)

    fun accounts(r: AdminPageResult<AdminAccountAccessResult>) = AdminPageResponse(r.items.map(::access), r.page, r.size, r.hasNext)

    fun changes(r: AdminPageResult<AdminAccessChangeResult>) = AdminPageResponse(r.items.map(::change), r.page, r.size, r.hasNext)
}
