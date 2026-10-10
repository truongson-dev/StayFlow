package com.diid.stayflow.authorization.domain.port.outbound
import com.diid.stayflow.authorization.domain.model.AdminAccess
import com.diid.stayflow.authorization.domain.model.AdminAccessChange
import com.diid.stayflow.authorization.domain.model.AdminActor
import com.diid.stayflow.authorization.domain.model.AdminPermission
import com.diid.stayflow.authorization.domain.model.AdminPermissionTemplate
import java.time.Instant

interface AdminAccessRepository {
    fun catalog(): List<AdminPermission>

    fun find(
        actor: AdminActor,
        lock: Boolean = false,
    ): AdminAccess?

    fun find(
        accountId: String,
        lock: Boolean = false,
    ): AdminAccess?

    fun initialize(
        actor: AdminActor,
        now: Instant,
        templateCode: String = "AGENCY_STANDARD",
    ): AdminAccess

    fun list(
        offset: Int,
        limit: Int,
    ): List<AdminAccess>

    fun save(
        access: AdminAccess,
        expectedRevision: Long,
    )

    fun append(change: AdminAccessChange)

    fun history(
        accountId: String,
        offset: Int,
        limit: Int,
    ): List<AdminAccessChange>

    fun templates(): List<AdminPermissionTemplate>

    fun template(
        code: String,
        lock: Boolean = false,
    ): AdminPermissionTemplate?

    fun saveTemplate(
        template: AdminPermissionTemplate,
        expectedRevision: Long?,
    )
}
