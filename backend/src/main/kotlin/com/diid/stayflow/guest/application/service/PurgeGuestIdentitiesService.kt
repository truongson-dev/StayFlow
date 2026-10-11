package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.port.inbound.PurgeGuestIdentitiesUseCase
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.domain.port.outbound.CheckinGroupRepository
import com.diid.stayflow.guest.domain.port.outbound.CheckinSubmissionRepository
import com.diid.stayflow.guest.domain.port.outbound.GuestIdentityRepository
import com.diid.stayflow.guest.domain.service.CheckinGroupRules
import java.time.Clock

/**
 * Retention job: each page runs in its own transaction so one failure never rolls back finished work. Every due row is
 * re-checked first: data an open booking or a recent closure still needs is moved to its new due time, not deleted.
 */
class PurgeGuestIdentitiesService(
    private val work: GuestUnitOfWork,
    private val groups: CheckinGroupRepository,
    private val identities: GuestIdentityRepository,
    private val retention: IdentityRetention,
    private val rules: CheckinGroupRules,
    private val clock: Clock,
    private val audit: GuestAuditTrail,
    private val submissions: CheckinSubmissionRepository? = null,
) : PurgeGuestIdentitiesUseCase {
    override fun execute(): Int {
        do {
            val expired =
                work.executeNew {
                    val now = clock.instant()
                    groups.lockExpired(now, PAGE).onEach {
                        groups.update(rules.expire(it, now))
                    }
                }
        } while (expired.size == PAGE)
        do {
            val cleared = work.executeNew { submissions?.clearClosedSecrets(clock.instant(), PAGE) ?: 0 }
        } while (cleared == PAGE)
        var purged = 0
        do {
            val page =
                work.executeNew {
                    val now = clock.instant()
                    val due = identities.lockDue(now, PAGE)
                    val expired = retention.expired(due, now)
                    expired.forEach {
                        identities.purgeScheduled(it, now)
                        audit.record(it.accommodationId, "identity_purged", "guest_identity", it.id, now, actorType = "SYSTEM")
                    }
                    due.size to expired.size
                }
            purged += page.second
        } while (page.first == PAGE)
        return purged
    }

    override fun overdue(): Long = work.executeNew { identities.countOverdue(clock.instant()) }

    companion object {
        const val PAGE = 100
    }
}
