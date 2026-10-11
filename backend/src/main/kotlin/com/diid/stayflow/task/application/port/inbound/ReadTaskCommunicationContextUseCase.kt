package com.diid.stayflow.task.application.port.inbound

import com.diid.stayflow.task.application.query.ReadTaskCommunicationContextQuery
import com.diid.stayflow.task.application.result.TaskCommunicationContextResult

/** Internal facts only; no authorization or callback to Communication. */
fun interface ReadTaskCommunicationContextUseCase {
    fun execute(query: ReadTaskCommunicationContextQuery): TaskCommunicationContextResult?
}
