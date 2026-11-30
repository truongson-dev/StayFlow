package com.diid.stayflow.authorization.adapter.inbound.web
import com.diid.stayflow.authorization.adapter.inbound.web.mapper.AdminAccessWebMapper
import com.diid.stayflow.authorization.adapter.inbound.web.request.AdminApplyTemplateRequest
import com.diid.stayflow.authorization.adapter.inbound.web.request.AdminPermissionChangeRequest
import com.diid.stayflow.authorization.adapter.inbound.web.request.AdminPermissionReplaceRequest
import com.diid.stayflow.authorization.adapter.inbound.web.request.AdminTemplateRequest
import com.diid.stayflow.authorization.application.command.ChangeAdminAccessCommand
import com.diid.stayflow.authorization.application.port.inbound.ApplyAdminTemplateUseCase
import com.diid.stayflow.authorization.application.port.inbound.GrantAdminPermissionsUseCase
import com.diid.stayflow.authorization.application.port.inbound.ListAdminAccountsUseCase
import com.diid.stayflow.authorization.application.port.inbound.ListAdminPermissionsUseCase
import com.diid.stayflow.authorization.application.port.inbound.ListAdminTemplatesUseCase
import com.diid.stayflow.authorization.application.port.inbound.RevokeAdminPermissionsUseCase
import com.diid.stayflow.authorization.application.port.inbound.SaveAdminPermissionsUseCase
import com.diid.stayflow.authorization.application.port.inbound.SaveAdminTemplateUseCase
import com.diid.stayflow.authorization.application.port.inbound.ViewAdminAccessHistoryUseCase
import com.diid.stayflow.authorization.application.port.inbound.ViewAdminAccessUseCase
import com.diid.stayflow.authorization.application.port.inbound.ViewMyAdminAccessUseCase
import com.diid.stayflow.authorization.application.query.AdminPageQuery
import jakarta.validation.Valid
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/authorization/admin")
class AdminAuthorizationController(
    private val permissions: ListAdminPermissionsUseCase,
    private val mine: ViewMyAdminAccessUseCase,
    private val accounts: ListAdminAccountsUseCase,
    private val read: ViewAdminAccessUseCase,
    private val history: ViewAdminAccessHistoryUseCase,
    private val replace: SaveAdminPermissionsUseCase,
    private val grant: GrantAdminPermissionsUseCase,
    private val revoke: RevokeAdminPermissionsUseCase,
    private val apply: ApplyAdminTemplateUseCase,
    private val templates: ListAdminTemplatesUseCase,
    private val save: SaveAdminTemplateUseCase,
    private val mapper: AdminAccessWebMapper,
) {
    @GetMapping("/permissions")
    fun permissions() = permissions.execute().map(mapper::permission)

    @GetMapping("/me")
    fun mine() = mapper.access(mine.execute())

    @GetMapping("/accounts")
    fun accounts(
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = mapper.accounts(accounts.execute(AdminPageQuery(page, size)))

    @GetMapping("/accounts/{id}")
    fun read(
        @PathVariable id: String,
    ) = mapper.access(read.execute(id))

    @GetMapping("/accounts/{id}/changes")
    fun history(
        @PathVariable id: String,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = mapper.changes(history.execute(id, AdminPageQuery(page, size)))

    @PutMapping("/accounts/{id}/permissions")
    fun replace(
        @PathVariable id: String,
        @Valid @RequestBody r: AdminPermissionReplaceRequest,
    ) = mapper.access(replace.execute(ChangeAdminAccessCommand(id, r.expectedRevision, r.permissionCodes)))

    @PostMapping("/accounts/{id}/permissions/grant")
    fun grant(
        @PathVariable id: String,
        @Valid @RequestBody r: AdminPermissionChangeRequest,
    ) = mapper.access(grant.execute(mapper.command(id, r)))

    @PostMapping("/accounts/{id}/permissions/revoke")
    fun revoke(
        @PathVariable id: String,
        @Valid @RequestBody r: AdminPermissionChangeRequest,
    ) = mapper.access(revoke.execute(mapper.command(id, r)))

    @PostMapping("/accounts/{id}/template")
    fun apply(
        @PathVariable id: String,
        @Valid @RequestBody r: AdminApplyTemplateRequest,
    ) = mapper.access(apply.execute(ChangeAdminAccessCommand(id, r.expectedRevision, templateCode = r.templateCode)))

    @GetMapping("/templates")
    fun templates() = templates.execute().map(mapper::template)

    @PutMapping("/templates/{code}")
    fun save(
        @PathVariable code: String,
        @Valid @RequestBody r: AdminTemplateRequest,
    ) = mapper.template(save.execute(mapper.command(code, r)))
}
