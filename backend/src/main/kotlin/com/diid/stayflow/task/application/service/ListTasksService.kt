package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.inbound.ListTasksUseCase
import com.diid.stayflow.task.application.port.outbound.TaskAuthorization
import com.diid.stayflow.task.application.port.outbound.TaskGuestNames
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.application.query.ListTasksQuery
import com.diid.stayflow.task.application.result.TaskPage
import com.diid.stayflow.task.domain.exception.invalid
import com.diid.stayflow.task.domain.model.TaskCategory
import com.diid.stayflow.task.domain.model.TaskListFilter
import com.diid.stayflow.task.domain.model.TaskListSort
import com.diid.stayflow.task.domain.model.TaskSource
import com.diid.stayflow.task.domain.model.TaskStatus
import com.diid.stayflow.task.domain.port.outbound.TaskActivityRepository
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock

class ListTasksService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val authorization: TaskAuthorization,
    private val tasks: TaskRepository,
    private val activities: TaskActivityRepository,
    private val guestNames: TaskGuestNames,
    private val clock: Clock,
) : ListTasksUseCase {
    override fun execute(query: ListTasksQuery) =
        taskOperation {
            work.execute {
                page(query.page, query.size)
                if (query.status != null && query.statuses != null) invalid("Use status or statuses, not both")
                if (query.statuses?.isEmpty() == true) invalid("At least one task status is required")
                val filter =
                    TaskListFilter(
                        query.search,
                        query.source?.let(TaskSource::parse),
                        query.statuses?.map(TaskStatus::parse)?.toSet() ?: query.status?.let(TaskStatus::parseFilter),
                        query.createdFrom,
                        query.createdUntil,
                        query.category?.let(TaskCategory::parse),
                        query.ownerStaffId?.takeIf { it.isNotBlank() },
                        query.roomId?.takeIf { it.isNotBlank() },
                        clock.instant().takeIf { query.overdue == true },
                        query.sort?.let(TaskListSort::parse) ?: TaskListSort.CREATED_DESC,
                    )
                val actor = access.actor(query.accommodationId)
                val guest = actor.type == "GUEST"
                if (!guest) access.requirePermission(actor, query.accommodationId, "task.task.read")
                val facts = access.claimFacts(actor, query.accommodationId)
                val all = !guest && facts.monitor
                val categories = if (all || guest) null else facts.categories
                val rows =
                    tasks.list(
                        query.accommodationId,
                        actor.id.takeIf { guest },
                        actor.id.takeIf { !guest && !all },
                        categories,
                        query.page * query.size,
                        query.size + 1,
                        filter,
                    )
                val shown = rows.take(query.size)
                val edits = activities.latestEdits(query.accommodationId, shown.map { it.id }.toSet())
                // Staff read whom a stay's task is for; a guest already knows.
                val guests = if (guest) emptyMap() else guestNames.of(query.accommodationId, shown.mapNotNull { it.reservationId }.toSet())
                TaskPage(
                    shown.map { task ->
                        val result =
                            task.result(facts).copy(
                                lastEditedAt = edits[task.id]?.occurredAt,
                                lastEditedByStaffId = edits[task.id]?.staffId,
                                guestName = task.reservationId?.let(guests::get),
                            )
                        if (guest) result.forGuest() else result
                    },
                    query.page,
                    query.size,
                    rows.size > query.size,
                )
            }
        }
}

internal fun page(
    page: Int,
    size: Int,
) {
    if (page !in 0..100000 || size !in 1..100) invalid("Invalid pagination")
}
