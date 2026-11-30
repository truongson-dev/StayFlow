package com.diid.stayflow.task.domain.model

import com.diid.stayflow.task.domain.exception.invalid
import java.text.Normalizer
import java.time.Instant
import java.util.Locale

/** Optional list predicates, intersected with the caller's visibility scope. */
data class TaskListFilter(
    val search: String? = null,
    val source: TaskSource? = null,
    /** The statuses to keep; null keeps every status. */
    val statuses: Set<TaskStatus>? = null,
    val createdFrom: Instant? = null,
    val createdUntil: Instant? = null,
    val category: TaskCategory? = null,
    val ownerStaffId: String? = null,
    val roomId: String? = null,
    /** When present, keep open, non-deferred tasks whose processing deadline is before this instant. */
    val overdueAt: Instant? = null,
    val sort: TaskListSort = TaskListSort.CREATED_DESC,
) {
    init {
        if (createdFrom != null && createdUntil != null && !createdFrom.isBefore(createdUntil)) invalid("Invalid task creation interval")
    }

    val searchKey: String? =
        search?.trim()?.takeIf { it.isNotEmpty() }?.let {
            Normalizer.normalize(it.lowercase(Locale.ROOT), Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").replace('đ', 'd')
        }
}

/**
 * Who a list row is attributed to: guest requests, work a staff member is named on (including inspection and rework
 * the process raised from that staff member's action), and the remaining system work. Broader than [Task.internal],
 * which only marks tasks staff created by hand.
 */
enum class TaskSource(
    val code: String,
) {
    GUEST("guest"),
    INTERNAL("internal"),
    SYSTEM("system"),
    ;

    companion object {
        fun parse(code: String) = entries.firstOrNull { it.code == code } ?: invalid("Invalid task source")
    }
}

enum class TaskListSort(
    val code: String,
) {
    CREATED_DESC("created_desc"),
    UPDATED_DESC("updated_desc"),
    ;

    companion object {
        fun parse(code: String) = entries.firstOrNull { it.code == code } ?: invalid("Invalid task sort")
    }
}
