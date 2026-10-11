package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.port.inbound.ViewAccessChangesUseCase
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.query.ViewChangesQuery
import com.diid.stayflow.authorization.application.result.AccessChangePageResult
import com.diid.stayflow.authorization.application.result.AccessChangeResult
import com.diid.stayflow.authorization.application.result.canonical
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.diid.stayflow.authorization.domain.port.outbound.AccessChangeRepository
import com.diid.stayflow.authorization.domain.port.outbound.StaffAccessRepository
import java.time.Instant
import java.util.Base64

class ViewAccessChangesService(
    private val work: AuthorizationUnitOfWork,
    private val guard: AuthorizationGuard,
    private val changes: AccessChangeRepository,
    private val accesses: StaffAccessRepository,
) : ViewAccessChangesUseCase {
    override fun execute(query: ViewChangesQuery): AccessChangePageResult =
        work.execute {
            if (query.size !in 1..100) throw AuthorizationFailure("INVALID_PAGE_SIZE", AuthorizationFailureKind.INVALID_INPUT)
            guard.requireAction(query.actor, "authorization.change.read", query.accommodationId)
            if (query.staffId != null &&
                accesses.find(query.staffId, query.accommodationId) == null
            ) {
                throw AuthorizationFailure("STAFF_ACCESS_NOT_FOUND", AuthorizationFailureKind.NOT_FOUND)
            }
            val cursor = query.cursor?.let(::decode)
            val rows = changes.findPage(query.accommodationId, query.staffId, cursor?.first, cursor?.second, query.size + 1)
            val items =
                rows.take(query.size).map {
                    AccessChangeResult(
                        it.id,
                        it.accommodationId,
                        it.targetStaffId,
                        it.actor.type.name,
                        it.actor.id,
                        it.action,
                        it.before.canonical(),
                        it.after.canonical(),
                        it.revision,
                        it.occurredAt,
                    )
                }
            val next =
                if (rows.size >
                    query.size
                ) {
                    items.last().let {
                        Base64.getUrlEncoder().withoutPadding().encodeToString(
                            "${it.occurredAt}|${it.id}".toByteArray(Charsets.UTF_8),
                        )
                    }
                } else {
                    null
                }
            AccessChangePageResult(items, next)
        }

    private fun decode(cursor: String): Pair<Instant, String> =
        try {
            require(cursor.length <= 1024)
            val parts = String(Base64.getUrlDecoder().decode(cursor), Charsets.UTF_8).split('|', limit = 2)
            require(parts.size == 2 && parts[1].isNotBlank())
            Instant.parse(parts[0]) to parts[1]
        } catch (_: RuntimeException) {
            throw AuthorizationFailure("INVALID_CURSOR", AuthorizationFailureKind.INVALID_INPUT)
        }
}
