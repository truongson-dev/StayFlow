package com.diid.stayflow.task.adapter.outbound.persistence

import com.diid.stayflow.task.adapter.outbound.persistence.entity.TaskJpaEntity
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskDeadlineCandidate
import com.diid.stayflow.task.domain.model.TaskDeadlineCursor
import com.diid.stayflow.task.domain.model.TaskHolderCandidate
import com.diid.stayflow.task.domain.model.TaskListFilter
import com.diid.stayflow.task.domain.model.TaskListSort
import com.diid.stayflow.task.domain.model.TaskSource
import com.diid.stayflow.task.domain.model.TaskStatus
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import jakarta.persistence.EntityManager
import jakarta.persistence.LockModeType
import java.time.Instant

class JpaTaskRepository(
    private val em: EntityManager,
) : TaskRepository {
    // PostgreSQL translate folds Vietnamese precomposed accents and removes combining marks.
    private val accented = "àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ" + ('\u0300'..'\u036f').joinToString("")
    private val plain = "aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd"

    override fun find(
        scope: String,
        id: String,
        lock: Boolean,
    ): Task? {
        val q =
            em
                .createQuery(
                    "select t from TaskJpaEntity t where t.accommodationId = :scope and t.id = :id",
                    TaskJpaEntity::class.java,
                ).setParameter("scope", scope)
                .setParameter("id", id)
        if (lock) q.lockMode = LockModeType.PESSIMISTIC_WRITE
        return q.resultList
            .firstOrNull()
            ?.also { if (lock) em.refresh(it, LockModeType.PESSIMISTIC_WRITE) }
            ?.domain()
    }

    override fun delete(
        scope: String,
        id: String,
    ) {
        em
            .createQuery(
                "delete from TaskJpaEntity t where t.accommodationId = :scope and t.id = :id",
            ).setParameter("scope", scope)
            .setParameter("id", id)
            .executeUpdate()
        em.flush()
    }

    override fun findAll(
        scope: String,
        ids: Set<String>,
    ): List<Task> =
        em
            .createQuery(
                "select t from TaskJpaEntity t where t.accommodationId = :scope and t.id in :ids order by t.id",
                TaskJpaEntity::class.java,
            ).setParameter("scope", scope)
            .setParameter("ids", ids)
            .resultList
            .map { it.domain() }

    override fun lockOrigin(
        scope: String,
        reservationId: String,
        origin: String,
    ) {
        em
            .createNativeQuery("select 1 from (select pg_advisory_xact_lock(hashtext(:scope), hashtext(:key))) l")
            .setParameter("scope", scope)
            .setParameter("key", "$reservationId:$origin")
            .singleResult
    }

    override fun latestForOrigins(
        scope: String,
        reservationIds: Set<String>,
        origin: String,
    ): List<Task> {
        if (reservationIds.isEmpty()) return emptyList()
        return em
            .createQuery(
                "select t from TaskJpaEntity t where t.accommodationId = :scope and t.reservationId in :reservations " +
                    "and t.origin = :origin and t.createdByStaffId is null and t.status not in :cancelled " +
                    "and not exists (select newer.id from TaskJpaEntity newer where newer.accommodationId = t.accommodationId " +
                    "and newer.reservationId = t.reservationId and newer.origin = t.origin and newer.createdByStaffId is null " +
                    "and newer.status not in :cancelled and (newer.createdAt > t.createdAt or (newer.createdAt = t.createdAt and newer.id > t.id)))",
                TaskJpaEntity::class.java,
            ).setParameter("scope", scope)
            .setParameter("reservations", reservationIds)
            .setParameter("origin", origin)
            .setParameter("cancelled", listOf(TaskStatus.CANCELLED_BY_GUEST.code, TaskStatus.CANCELLED_BY_RECEPTION.code))
            .resultList
            .map { it.domain() }
    }

    override fun latestForOrigin(
        scope: String,
        reservationId: String,
        origin: String,
    ): Task? =
        em
            .createQuery(
                "select t from TaskJpaEntity t where t.accommodationId = :scope and t.reservationId = :reservation " +
                    "and t.origin = :origin and t.createdByStaffId is null and t.status not in :cancelled " +
                    "order by t.createdAt desc, t.id desc",
                TaskJpaEntity::class.java,
            ).setParameter("scope", scope)
            .setParameter("reservation", reservationId)
            .setParameter("origin", origin)
            .setParameter("cancelled", listOf(TaskStatus.CANCELLED_BY_GUEST.code, TaskStatus.CANCELLED_BY_RECEPTION.code))
            .setMaxResults(1)
            .resultList
            .firstOrNull()
            ?.domain()

    override fun openCleaningForRoom(
        scope: String,
        roomId: String,
    ): List<Task> =
        em
            .createQuery(
                "select t from TaskJpaEntity t where t.accommodationId=:scope and t.roomId=:room " +
                    "and t.origin in ('checkout_finalized','room_status_changed','housekeeping_inspection','housekeeping_rework') " +
                    "and t.status not in ('completed','cancelled_by_guest','cancelled_by_reception') order by t.id",
                TaskJpaEntity::class.java,
            ).setParameter("scope", scope)
            .setParameter("room", roomId)
            .setLockMode(LockModeType.PESSIMISTIC_WRITE)
            .resultList
            .map { it.domain() }

    override fun save(task: Task): Task {
        val row = em.merge(task.entity())
        em.flush()
        // Return PostgreSQL's stored timestamp precision so clients can reuse this optimistic version immediately.
        em.refresh(row)
        return row.domain()
    }

    override fun openForStay(
        scope: String,
        reservationId: String,
        roomId: String?,
    ): List<Task> =
        em
            .createQuery(
                "select t from TaskJpaEntity t where t.accommodationId = :scope and t.reservationId = :reservation " +
                    (if (roomId == null) "" else "and t.roomId = :room ") +
                    "and t.status not in ('completed', 'cancelled_by_guest', 'cancelled_by_reception') order by t.id",
                TaskJpaEntity::class.java,
            ).setParameter("scope", scope)
            .setParameter("reservation", reservationId)
            .apply { if (roomId != null) setParameter("room", roomId) }
            .setLockMode(LockModeType.PESSIMISTIC_WRITE)
            .resultList
            .map { it.domain() }

    override fun list(
        scope: String,
        reservationId: String?,
        staffId: String?,
        categories: Set<String>?,
        offset: Int,
        limit: Int,
        filter: TaskListFilter,
    ): List<Task> {
        val predicates = mutableListOf("t.accommodationId = :scope")
        if (reservationId != null) predicates += "t.reservationId = :reservation and t.createdByStaffId is null and t.origin = 'manual'"
        if (staffId !=
            null
        ) {
            predicates +=
                if (categories.isNullOrEmpty()) {
                    "t.ownerStaffId = :staff"
                } else {
                    "(t.ownerStaffId = :staff or (t.ownerStaffId is null and t.category in :categories))"
                }
        }
        if (filter.searchKey != null) predicates += "locate(:search, translate(lower(t.content), :accented, :plain)) > 0"
        when (filter.source) {
            TaskSource.GUEST -> {
                predicates += "t.reservationId is not null and t.createdByStaffId is null and t.origin = 'manual'"
            }

            TaskSource.INTERNAL -> {
                predicates += "t.createdByStaffId is not null"
            }

            TaskSource.SYSTEM -> {
                predicates +=
                    "t.createdByStaffId is null and not (t.reservationId is not null and t.origin = 'manual')"
            }

            null -> {
                Unit
            }
        }
        if (filter.statuses != null) predicates += "t.status in :statuses"
        if (filter.category != null) predicates += "t.category = :category"
        if (filter.createdFrom != null) predicates += "t.createdAt >= :createdFrom"
        if (filter.createdUntil != null) predicates += "t.createdAt < :createdUntil"
        if (filter.ownerStaffId != null) predicates += "t.ownerStaffId = :ownerStaffId"
        if (filter.roomId != null) predicates += "t.roomId = :roomId"
        if (filter.overdueAt != null) {
            predicates += "t.processingDeadlineAt is not null and t.processingDeadlineAt < :overdueAt"
            predicates += "t.status in ('broadcasted', 'claimed', 'escalated_to_reception', 'force_assigned')"
            // A recorded deferral pauses the processing clock; resume() moves the deadline before it can be overdue.
            predicates += "t.deferredUntil is null"
        }
        val order =
            when (filter.sort) {
                TaskListSort.CREATED_DESC -> "t.createdAt desc, t.id desc"
                TaskListSort.UPDATED_DESC -> "t.updatedAt desc, t.id desc"
            }
        val q =
            em
                .createQuery(
                    "select t from TaskJpaEntity t where " + predicates.joinToString(" and ") + " order by $order",
                    TaskJpaEntity::class.java,
                ).setParameter("scope", scope)
        if (reservationId != null) q.setParameter("reservation", reservationId)
        if (staffId != null) {
            q.setParameter("staff", staffId)
            if (!categories.isNullOrEmpty()) q.setParameter("categories", categories)
        }
        if (filter.searchKey !=
            null
        ) {
            q.setParameter("search", filter.searchKey).setParameter("accented", accented).setParameter("plain", plain)
        }
        filter.statuses?.let { statuses -> q.setParameter("statuses", statuses.map { it.code }) }
        filter.category?.let { q.setParameter("category", it.code) }
        filter.createdFrom?.let { q.setParameter("createdFrom", it) }
        filter.createdUntil?.let { q.setParameter("createdUntil", it) }
        filter.ownerStaffId?.let { q.setParameter("ownerStaffId", it) }
        filter.roomId?.let { q.setParameter("roomId", it) }
        filter.overdueAt?.let { q.setParameter("overdueAt", it) }
        return q
            .setFirstResult(offset)
            .setMaxResults(limit)
            .resultList
            .map { it.domain() }
    }

    override fun deadlineCandidates(
        after: TaskDeadlineCursor?,
        limit: Int,
    ): List<TaskDeadlineCandidate> {
        val cursor = if (after == null) "" else " and (t.accommodationId > :scope or (t.accommodationId = :scope and t.id > :id))"
        val query =
            em.createQuery(
                "select t from TaskJpaEntity t where (((t.ownerStaffId is null and t.status = 'broadcasted') or " +
                    "(t.ownerStaffId is not null and t.processingStartedAt is not null and t.processingEscalatedAt is null and " +
                    "t.status in ('claimed', 'force_assigned'))) " +
                    "or (t.deferredUntil is not null and " +
                    "t.status in ('broadcasted','claimed','force_assigned','escalated_to_reception')))" +
                    cursor +
                    " order by t.accommodationId, t.id",
                TaskJpaEntity::class.java,
            )
        if (after != null) query.setParameter("scope", after.accommodationId).setParameter("id", after.taskId)
        return query.setMaxResults(limit).resultList.map {
            val task = it.domain()
            TaskDeadlineCandidate(
                it.accommodationId,
                it.id,
                it.createdAt,
                it.remindedAt,
                task.processing.takeIf { task.inProgress },
                task.waitingSlaAnchor,
                it.deferredUntil,
            )
        }
    }

    override fun held(
        scope: String,
        staffId: String,
    ): List<Task> =
        em
            .createQuery(
                "select t from TaskJpaEntity t where t.accommodationId = :scope and t.ownerStaffId = :staff " +
                    "and t.status in ('claimed', 'force_assigned') order by t.id",
                TaskJpaEntity::class.java,
            ).setParameter("scope", scope)
            .setParameter("staff", staffId)
            .resultList
            .map { it.domain() }

    override fun holderCandidates(
        after: TaskDeadlineCursor?,
        limit: Int,
    ): List<TaskHolderCandidate> {
        val cursor = if (after == null) "" else " and (t.accommodationId > :scope or (t.accommodationId = :scope and t.id > :id))"
        val query =
            em.createQuery(
                "select t from TaskJpaEntity t where t.status in ('claimed', 'force_assigned')" + cursor +
                    " order by t.accommodationId, t.id",
                TaskJpaEntity::class.java,
            )
        if (after != null) query.setParameter("scope", after.accommodationId).setParameter("id", after.taskId)
        return query.setMaxResults(limit).resultList.map { TaskHolderCandidate(it.accommodationId, it.id, requireNotNull(it.ownerStaffId)) }
    }
}
