package com.diid.stayflow.analytic.adapter.outbound.logging

import com.diid.stayflow.analytic.application.port.outbound.ProcessEventRejections
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import org.slf4j.LoggerFactory

/** One WARN per rejected event with its BPMN coordinates, DiFlow's reason and the failed backlog; never actor or attribute values. */
class LoggingProcessEventRejections : ProcessEventRejections {
    private val logger = LoggerFactory.getLogger(javaClass)

    override fun report(
        event: ProcessEvent,
        failedEvents: Long,
    ) {
        logger.warn(
            "DiFlow rejected event {} ({} {} {}): {}; failed events in diflow_outbox: {}",
            event.eventId,
            event.processId,
            event.elementId,
            event.lifecycle,
            event.failureReason ?: "no reason",
            failedEvents,
        )
    }
}
