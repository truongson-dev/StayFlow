package com.diid.stayflow.task.application.query

data class TaskOutcomesQuery(
    val accommodationId: String,
    val taskIds: Set<String>,
)
