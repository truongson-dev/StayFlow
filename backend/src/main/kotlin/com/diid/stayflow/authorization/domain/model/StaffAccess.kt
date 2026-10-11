package com.diid.stayflow.authorization.domain.model

import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import java.time.Instant

/** One consistency boundary for roles, explicit grants, delegation scope and history revision. */
class StaffAccess private constructor(
    val staffId: String,
    val accommodationId: String,
    val revision: Long,
    val snapshot: AccessSnapshot,
    val createdAt: Instant,
    val updatedAt: Instant,
) {
    init {
        require(revision >= 0)
    }

    fun requireRevision(expected: Long) {
        if (expected < 0) throw AuthorizationFailure("INVALID_REVISION", AuthorizationFailureKind.INVALID_INPUT)
        if (revision != expected) throw AuthorizationFailure("STAFF_ACCESS_REVISION_CONFLICT", AuthorizationFailureKind.CONFLICT)
    }

    fun change(
        after: AccessSnapshot,
        actor: AuthorizationActor,
        action: String,
        id: String,
        now: Instant,
    ): Pair<StaffAccess, AccessChange> {
        if (revision == Long.MAX_VALUE) throw AuthorizationFailure("STAFF_ACCESS_REVISION_EXHAUSTED", AuthorizationFailureKind.CONFLICT)
        val next = StaffAccess(staffId, accommodationId, revision + 1, after, createdAt, now)
        return next to AccessChange(id, accommodationId, staffId, AccessChangeActor.of(actor), action, snapshot, after, next.revision, now)
    }

    override fun equals(other: Any?): Boolean =
        other is StaffAccess && staffId == other.staffId &&
            accommodationId == other.accommodationId && revision == other.revision && snapshot == other.snapshot &&
            createdAt == other.createdAt && updatedAt == other.updatedAt

    override fun hashCode(): Int = listOf(staffId, accommodationId, revision, snapshot, createdAt, updatedAt).hashCode()

    companion object {
        fun initialize(
            staffId: String,
            accommodationId: String,
            snapshot: AccessSnapshot,
            actor: AuthorizationActor,
            changeId: String,
            now: Instant,
        ): Pair<StaffAccess, AccessChange> {
            require(staffId.isNotBlank() && accommodationId.isNotBlank()) { "Staff access requires identity and scope" }
            val access = StaffAccess(staffId, accommodationId, 1, snapshot, now, now)
            val history =
                AccessChange(
                    changeId,
                    accommodationId,
                    staffId,
                    AccessChangeActor.of(actor),
                    "INITIALIZE_ACCESS",
                    AccessSnapshot(emptySet(), emptySet(), emptySet()),
                    snapshot,
                    access.revision,
                    now,
                )
            return access to history
        }

        /** Stored revisions and snapshots are historical facts, not a new access change. */
        internal fun rehydrate(
            staffId: String,
            accommodationId: String,
            revision: Long,
            snapshot: AccessSnapshot,
            createdAt: Instant,
            updatedAt: Instant,
        ): StaffAccess = StaffAccess(staffId, accommodationId, revision, snapshot, createdAt, updatedAt)
    }
}
