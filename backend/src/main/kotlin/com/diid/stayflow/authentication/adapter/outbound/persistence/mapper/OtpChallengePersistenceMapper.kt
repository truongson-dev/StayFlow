package com.diid.stayflow.authentication.adapter.outbound.persistence.mapper

import com.diid.stayflow.authentication.adapter.outbound.persistence.entity.OtpChallengeJpaEntity
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.model.OtpChallenge
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.model.VerificationScope

/** Copies OTP data both ways, preserving attempts, timestamps and the digest used to detect account changes. */
class OtpChallengePersistenceMapper {
    fun toDomain(row: OtpChallengeJpaEntity) =
        OtpChallenge.rehydrate(
            id = row.id,
            subject = Subject(SubjectType.valueOf(row.subjectType), row.subjectId, row.accommodationId),
            purpose = ChallengePurpose.valueOf(row.purpose),
            secretHash = row.secretHash,
            actionDigest = row.actionDigest,
            scope = VerificationScope.restore(row.scopeOperation, row.scopeTargetId),
            attemptCount = row.attemptCount,
            expiresAt = row.expiresAt,
            resendAvailableAt = row.resendAvailableAt,
            consumedAt = row.consumedAt,
            invalidatedAt = row.invalidatedAt,
            createdAt = row.createdAt,
            updatedAt = row.updatedAt,
        )

    fun toEntity(challenge: OtpChallenge) =
        OtpChallengeJpaEntity(
            id = challenge.id,
            subjectType = challenge.subject.type.name,
            subjectId = challenge.subject.id,
            accommodationId = challenge.subject.accommodationId,
            purpose = challenge.purpose.name,
            secretHash = challenge.secretHash,
            actionDigest = challenge.actionDigest,
            scopeOperation = challenge.scope.operation,
            scopeTargetId = challenge.scope.targetId,
            attemptCount = challenge.attemptCount,
            expiresAt = challenge.expiresAt,
            resendAvailableAt = challenge.resendAvailableAt,
            consumedAt = challenge.consumedAt,
            invalidatedAt = challenge.invalidatedAt,
            createdAt = challenge.createdAt,
            updatedAt = challenge.updatedAt,
        )
}
