package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.port.inbound.ListStaffActivitiesUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffSubscription
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.application.query.ListStaffActivitiesQuery
import com.diid.stayflow.staff.application.result.StaffActivityPageResult
import com.diid.stayflow.staff.application.result.StaffActivityResult
import com.diid.stayflow.staff.domain.exception.invalid
import com.diid.stayflow.staff.domain.port.outbound.StaffActivityRepository
import java.time.Instant
import java.util.Base64

class ListStaffActivitiesService(
    private val work: StaffUnitOfWork,
    private val access: StaffAccess,
    private val activities: StaffActivityRepository,
    private val subscription: StaffSubscription,
) : ListStaffActivitiesUseCase {
    override fun execute(input: ListStaffActivitiesQuery) =
        work.execute {
            if (input.size !in 1..100 ||
                (input.from != null && input.until != null && !input.from.isBefore(input.until))
            ) {
                invalid("Invalid activity filter")
            }
            val actor = access.actor()
            val staffId = input.staffId ?: actor.id.takeIf { actor.type == "STAFF" }
            if (actor.type == "STAFF" &&
                actor.id == staffId
            ) {
                access.scope(actor, input.accommodationId)
                subscription.requireAssigned(input.accommodationId)
            } else {
                access.require(actor, input.accommodationId, "staff.activity.read")
            }
            val cursor = input.cursor?.let { decode(it) }
            val rows =
                activities.list(
                    input.accommodationId,
                    staffId,
                    input.from,
                    input.until,
                    cursor?.first,
                    cursor?.second,
                    input.size + 1,
                )
            val items = rows.take(input.size)
            val next =
                items
                    .lastOrNull()
                    ?.takeIf {
                        rows.size > input.size
                    }?.let {
                        Base64.getUrlEncoder().withoutPadding().encodeToString(
                            "${it.occurredAt}|${it.id}".toByteArray(Charsets.UTF_8),
                        )
                    }
            StaffActivityPageResult(
                items.map {
                    StaffActivityResult(
                        it.id,
                        it.accommodationId,
                        it.staffId,
                        it.shiftId,
                        it.action,
                        it.targetType,
                        it.targetId,
                        it.details,
                        it.occurredAt,
                    )
                },
                next,
            )
        }

    private fun decode(cursor: String): Pair<Instant, String> =
        try {
            if (cursor.length > 512) invalid("Invalid activity cursor")
            val parts = String(Base64.getUrlDecoder().decode(cursor), Charsets.UTF_8).split('|')
            if (parts.size != 2 || parts[1].isBlank()) invalid("Invalid activity cursor")
            Instant.parse(parts[0]) to parts[1]
        } catch (e: IllegalArgumentException) {
            invalid("Invalid activity cursor")
        } catch (e: java.time.format.DateTimeParseException) {
            invalid("Invalid activity cursor")
        }
}
