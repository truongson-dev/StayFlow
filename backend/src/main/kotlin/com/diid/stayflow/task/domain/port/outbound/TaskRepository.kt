package com.diid.stayflow.task.domain.port.outbound

import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskActivity
import com.diid.stayflow.task.domain.model.TaskAttachment
import com.diid.stayflow.task.domain.model.TaskDeadlineCandidate
import com.diid.stayflow.task.domain.model.TaskDeadlineCursor
import com.diid.stayflow.task.domain.model.TaskHolderCandidate
import com.diid.stayflow.task.domain.model.TaskListFilter
import java.time.Instant

interface TaskRepository {
    fun find(
        scope: String,
        id: String,
        lock: Boolean = false,
    ): Task?

    fun findAll(
        scope: String,
        ids: Set<String>,
    ): List<Task>

    /** Serializes system task creation for one reservation and origin until the transaction ends. */
    fun lockOrigin(
        scope: String,
        reservationId: String,
        origin: String,
    )

    /** Latest system task of this origin for the reservation that has not been cancelled (by the guest or reception). */
    fun latestForOrigins(
        scope: String,
        reservationIds: Set<String>,
        origin: String,
    ): List<Task>

    fun latestForOrigin(
        scope: String,
        reservationId: String,
        origin: String,
    ): Task?

    /** Open checkout-cleaning work, locked by id after the caller locks the room. */
    fun openCleaningForRoom(
        scope: String,
        roomId: String,
    ): List<Task>

    fun save(task: Task): Task

    /** The stay's tasks not yet completed or cancelled, on [roomId] or on any room when it is null, locked, by id. */
    fun openForStay(
        scope: String,
        reservationId: String,
        roomId: String? = null,
    ): List<Task>

    fun delete(
        scope: String,
        id: String,
    )

    fun list(
        scope: String,
        reservationId: String?,
        staffId: String?,
        categories: Set<String>?,
        offset: Int,
        limit: Int,
        filter: TaskListFilter = TaskListFilter(),
    ): List<Task>

    fun deadlineCandidates(
        after: TaskDeadlineCursor?,
        limit: Int,
    ): List<TaskDeadlineCandidate>

    /** Claimed and force-assigned tasks [staffId] still holds, by id. */
    fun held(
        scope: String,
        staffId: String,
    ): List<Task>

    /** A page of every held task across hotels, by hotel and id, for the shift-end sweep. */
    fun holderCandidates(
        after: TaskDeadlineCursor?,
        limit: Int,
    ): List<TaskHolderCandidate>
}

interface TaskAttachmentRepository {
    fun save(attachment: TaskAttachment)

    fun find(
        scope: String,
        taskId: String,
        id: String,
    ): TaskAttachment?

    fun list(
        scope: String,
        taskId: String,
    ): List<TaskAttachment>
}

interface TaskActivityRepository {
    fun removedAttachmentIds(
        scope: String,
        taskId: String,
    ): Set<String>

    fun latestEdits(
        scope: String,
        taskIds: Set<String>,
    ): Map<String, TaskActivity>

    fun append(activity: TaskActivity)

    fun list(
        scope: String,
        taskId: String,
        offset: Int,
        limit: Int,
    ): List<TaskActivity>
}
