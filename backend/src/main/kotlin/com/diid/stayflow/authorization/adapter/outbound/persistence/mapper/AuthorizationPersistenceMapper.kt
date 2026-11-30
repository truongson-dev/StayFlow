package com.diid.stayflow.authorization.adapter.outbound.persistence.mapper

import com.diid.stayflow.authorization.adapter.outbound.persistence.entity.AccessChangeJpaEntity
import com.diid.stayflow.authorization.adapter.outbound.persistence.entity.PermissionJpaEntity
import com.diid.stayflow.authorization.adapter.outbound.persistence.entity.RoleTemplateJpaEntity
import com.diid.stayflow.authorization.adapter.outbound.persistence.entity.StaffAccessJpaEntity
import com.diid.stayflow.authorization.application.result.canonical
import com.diid.stayflow.authorization.domain.model.AccessChange
import com.diid.stayflow.authorization.domain.model.AccessChangeActor
import com.diid.stayflow.authorization.domain.model.AccessChangeActorType
import com.diid.stayflow.authorization.domain.model.AccessSnapshot
import com.diid.stayflow.authorization.domain.model.Permission
import com.diid.stayflow.authorization.domain.model.RoleTemplate
import com.diid.stayflow.authorization.domain.model.StaffAccess
import com.fasterxml.jackson.databind.ObjectMapper
import java.sql.Timestamp
import java.time.Instant
import java.time.OffsetDateTime

class AuthorizationPersistenceMapper(
    private val json: ObjectMapper,
) {
    fun accessProjection(row: Array<*>): StaffAccess {
        val snapshot = json.readTree(row[5] as String)

        fun codes(key: String): Set<String> {
            val values = requireNotNull(snapshot[key])
            require(values.isArray && values.all { it.isTextual }) { "Invalid persisted access snapshot" }
            return values.map { it.textValue() }.toSet()
        }
        return StaffAccess.rehydrate(
            row[0] as String,
            row[1] as String,
            (row[2] as Number).toLong(),
            AccessSnapshot(codes("role_codes"), codes("permission_codes"), codes("delegatable_permission_codes")),
            instant(row[3]),
            instant(row[4]),
        )
    }

    private fun instant(value: Any?): Instant =
        when (value) {
            is Instant -> value
            is OffsetDateTime -> value.toInstant()
            is Timestamp -> value.toInstant()
            else -> error("Unsupported persisted timestamp")
        }

    fun permission(row: PermissionJpaEntity) =
        Permission(row.code, row.domainCode, row.name, row.description, row.staffAssignable, row.active, row.requiresWorkShift)

    fun role(
        row: RoleTemplateJpaEntity,
        permissions: Set<String>,
    ) = RoleTemplate(row.code, row.name, row.description, row.active, permissions)

    fun access(
        row: StaffAccessJpaEntity,
        roles: Set<String>,
        permissions: Set<String>,
        delegations: Set<String>,
    ) = StaffAccess.rehydrate(
        row.staffId,
        row.accommodationId,
        row.revision,
        AccessSnapshot(roles, permissions, delegations),
        row.createdAt,
        row.updatedAt,
    )

    fun change(row: AccessChangeJpaEntity) =
        AccessChange(
            row.id,
            row.accommodationId,
            row.targetStaffId,
            AccessChangeActor(AccessChangeActorType.valueOf(row.actorType), row.actorId),
            row.action,
            snapshot(row.beforeState),
            snapshot(row.afterState),
            row.revision,
            row.occurredAt,
        )

    fun change(change: AccessChange) =
        AccessChangeJpaEntity(
            change.id,
            change.accommodationId,
            change.targetStaffId,
            change.actor.type.name,
            change.actor.id,
            change.action,
            change.before.canonical(),
            change.after.canonical(),
            change.revision,
            change.occurredAt,
        )

    private fun snapshot(values: Map<String, List<String>>) =
        AccessSnapshot(
            values.getValue("role_codes").toSet(),
            values.getValue("permission_codes").toSet(),
            values.getValue("delegatable_permission_codes").toSet(),
        )
}
