package com.diid.stayflow.authorization.adapter.inbound.web

import com.diid.stayflow.authorization.adapter.inbound.web.mapper.AuthorizationWebMapper
import com.diid.stayflow.authorization.adapter.inbound.web.request.DelegationChangeRequest
import com.diid.stayflow.authorization.adapter.inbound.web.request.PermissionChangeRequest
import com.diid.stayflow.authorization.adapter.inbound.web.request.RoleChangeRequest
import com.diid.stayflow.authorization.application.port.inbound.ApplyStaffRolesUseCase
import com.diid.stayflow.authorization.application.port.inbound.GrantStaffPermissionsUseCase
import com.diid.stayflow.authorization.application.port.inbound.ListPermissionsUseCase
import com.diid.stayflow.authorization.application.port.inbound.ListRoleTemplatesUseCase
import com.diid.stayflow.authorization.application.port.inbound.RevokeStaffPermissionsUseCase
import com.diid.stayflow.authorization.application.port.inbound.SetStaffDelegationsUseCase
import com.diid.stayflow.authorization.application.port.inbound.ViewAccessChangesUseCase
import com.diid.stayflow.authorization.application.port.inbound.ViewMyAccessUseCase
import com.diid.stayflow.authorization.application.port.inbound.ViewStaffAccessUseCase
import com.diid.stayflow.authorization.application.port.outbound.CurrentActorReader
import com.diid.stayflow.authorization.application.query.ListPermissionsQuery
import com.diid.stayflow.authorization.application.query.ListRoleTemplatesQuery
import com.diid.stayflow.authorization.application.query.ViewChangesQuery
import com.diid.stayflow.authorization.application.query.ViewMyAccessQuery
import com.diid.stayflow.authorization.application.query.ViewStaffAccessQuery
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
@RequestMapping("/api/authorization")
class AuthorizationController(
    private val current: CurrentActorReader,
    private val mapper: AuthorizationWebMapper,
    private val permissions: ListPermissionsUseCase,
    private val templates: ListRoleTemplatesUseCase,
    private val mine: ViewMyAccessUseCase,
    private val staff: ViewStaffAccessUseCase,
    private val history: ViewAccessChangesUseCase,
    private val grant: GrantStaffPermissionsUseCase,
    private val revoke: RevokeStaffPermissionsUseCase,
    private val roles: ApplyStaffRolesUseCase,
    private val delegations: SetStaffDelegationsUseCase,
) {
    @GetMapping("/permissions")
    fun permissions() = permissions.execute(ListPermissionsQuery(mapper.actor(current.requireCurrent()))).map(mapper::permission)

    @GetMapping("/role-templates")
    fun templates() = templates.execute(ListRoleTemplatesQuery(mapper.actor(current.requireCurrent()))).map(mapper::role)

    @GetMapping("/accommodations/{id}/me")
    fun mine(
        @PathVariable id: String,
    ) = mapper.mine(mine.execute(ViewMyAccessQuery(current.requireCurrent(), id)))

    @GetMapping("/accommodations/{id}/staff/{staffId}")
    fun staff(
        @PathVariable id: String,
        @PathVariable staffId: String,
    ) = mapper.access(staff.execute(ViewStaffAccessQuery(current.requireCurrent(), id, staffId)))

    @GetMapping("/accommodations/{id}/changes")
    fun history(
        @PathVariable id: String,
        @RequestParam(required = false) staffId: String?,
        @RequestParam(required = false) cursor: String?,
        @RequestParam(defaultValue = "20") size: Int,
    ) = mapper.history(history.execute(ViewChangesQuery(current.requireCurrent(), id, staffId, cursor, size)))

    @PostMapping("/accommodations/{id}/staff/{staffId}/permissions/grant")
    fun grant(
        @PathVariable id: String,
        @PathVariable staffId: String,
        @Valid @RequestBody request: PermissionChangeRequest,
    ) = mapper.access(grant.execute(mapper.command(current.requireCurrent(), id, staffId, request)))

    @PostMapping("/accommodations/{id}/staff/{staffId}/permissions/revoke")
    fun revoke(
        @PathVariable id: String,
        @PathVariable staffId: String,
        @Valid @RequestBody request: PermissionChangeRequest,
    ) = mapper.access(revoke.execute(mapper.command(current.requireCurrent(), id, staffId, request)))

    @PutMapping("/accommodations/{id}/staff/{staffId}/roles")
    fun roles(
        @PathVariable id: String,
        @PathVariable staffId: String,
        @Valid @RequestBody request: RoleChangeRequest,
    ) = mapper.access(roles.execute(mapper.command(current.requireCurrent(), id, staffId, request)))

    @PutMapping("/accommodations/{id}/staff/{staffId}/delegations")
    fun delegations(
        @PathVariable id: String,
        @PathVariable staffId: String,
        @Valid @RequestBody request: DelegationChangeRequest,
    ) = mapper.access(delegations.execute(mapper.command(current.requireCurrent(), id, staffId, request)))
}
