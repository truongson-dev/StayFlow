package com.diid.stayflow.authorization.adapter.inbound.web.request
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.PositiveOrZero
import jakarta.validation.constraints.Size

data class AdminPermissionChangeRequest(
    @field:PositiveOrZero val expectedRevision: Long,
    @field:Size(min = 1, max = 100) val permissionCodes: Set<String>,
)

data class AdminApplyTemplateRequest(
    @field:PositiveOrZero val expectedRevision: Long,
    @field:NotBlank val templateCode: String,
)

data class AdminTemplateRequest(
    @field:NotBlank @field:Size(max = 160) val name: String,
    @field:Size(max = 2000) val description: String?,
    val active: Boolean = true,
    @field:Size(max = 100) val permissionCodes: Set<String>,
    @field:PositiveOrZero val expectedRevision: Long? = null,
)

data class AdminPermissionReplaceRequest(
    @field:PositiveOrZero val expectedRevision: Long,
    @field:Size(max = 100) val permissionCodes: Set<String>,
)
