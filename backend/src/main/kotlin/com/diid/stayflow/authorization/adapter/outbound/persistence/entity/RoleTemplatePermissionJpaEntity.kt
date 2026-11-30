package com.diid.stayflow.authorization.adapter.outbound.persistence.entity

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Id
import jakarta.persistence.IdClass
import jakarta.persistence.Table
import java.io.Serializable

data class RoleTemplatePermissionId(
    var roleCode: String = "",
    var permissionCode: String = "",
) : Serializable

@Entity
@Table(name = "authorization_role_template_permissions")
@IdClass(RoleTemplatePermissionId::class)
open class RoleTemplatePermissionJpaEntity(
    @field:Id @field:Column(name = "role_code", columnDefinition = "text") open var roleCode: String = "",
    @field:Id @field:Column(name = "permission_code", columnDefinition = "text") open var permissionCode: String = "",
)
