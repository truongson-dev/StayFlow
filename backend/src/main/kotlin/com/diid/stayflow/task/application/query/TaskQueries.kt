package com.diid.stayflow.task.application.query

import java.time.Instant

data class TaskQuery(
    val accommodationId: String,
    val taskId: String,
)

data class ListTasksQuery(
    val accommodationId: String,
    val page: Int = 0,
    val size: Int = 50,
    val search: String? = null,
    val source: String? = null,
    val status: String? = null,
    val createdFrom: Instant? = null,
    val createdUntil: Instant? = null,
    val statuses: Set<String>? = null,
    val category: String? = null,
    val ownerStaffId: String? = null,
    val roomId: String? = null,
    val overdue: Boolean? = null,
    val sort: String? = null,
)

data class TaskAttachmentQuery(
    val accommodationId: String,
    val taskId: String,
    val attachmentId: String,
)

data class TaskActivityQuery(
    val accommodationId: String,
    val taskId: String,
    val page: Int = 0,
    val size: Int = 50,
)
