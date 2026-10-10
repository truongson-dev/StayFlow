package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.result.TaskOperationException
import com.diid.stayflow.task.application.result.TaskOperationFailureKind
import com.diid.stayflow.task.domain.exception.TaskFailure

internal fun <T> taskOperation(block: () -> T): T =
    try {
        block()
    } catch (failure: TaskFailure) {
        throw TaskOperationException(
            failure.code,
            TaskOperationFailureKind.valueOf(failure.kind.name),
            failure.message ?: failure.code,
            failure.params,
        )
    }
