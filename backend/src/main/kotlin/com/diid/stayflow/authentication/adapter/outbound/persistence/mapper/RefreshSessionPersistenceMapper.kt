package com.diid.stayflow.authentication.adapter.outbound.persistence.mapper

import com.diid.stayflow.authentication.adapter.outbound.persistence.entity.RefreshSessionJpaEntity
import com.diid.stayflow.authentication.domain.model.RefreshSession
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType

/** Preserves stored audit, rotation and revocation times instead of deriving them when reading. */
class RefreshSessionPersistenceMapper {
    fun toDomain(row: RefreshSessionJpaEntity) =
        RefreshSession.rehydrate(
            id = row.id,
            subject = Subject(SubjectType.valueOf(row.subjectType), row.subjectId, row.accommodationId),
            refreshJti = row.refreshJti,
            familyId = row.familyId,
            tokenHash = row.tokenHash,
            issuedAt = row.issuedAt,
            rotatedAt = row.rotatedAt,
            revokedAt = row.revokedAt,
            replacedByJti = row.replacedByJti,
            createdAt = row.createdAt,
            updatedAt = row.updatedAt,
            revokePermissionsVerifiedAt = row.revokePermissionsVerifiedAt,
            roomActivationVerifiedAt = row.roomActivationVerifiedAt,
        )

    fun toEntity(session: RefreshSession) =
        RefreshSessionJpaEntity(
            id = session.id,
            subjectType = session.subject.type.name,
            subjectId = session.subject.id,
            accommodationId = session.subject.accommodationId,
            refreshJti = session.refreshJti,
            familyId = session.familyId,
            tokenHash = session.tokenHash,
            issuedAt = session.issuedAt,
            rotatedAt = session.rotatedAt,
            revokedAt = session.revokedAt,
            replacedByJti = session.replacedByJti,
            createdAt = session.createdAt,
            updatedAt = session.updatedAt,
            revokePermissionsVerifiedAt = session.revokePermissionsVerifiedAt,
            roomActivationVerifiedAt = session.roomActivationVerifiedAt,
        )
}
