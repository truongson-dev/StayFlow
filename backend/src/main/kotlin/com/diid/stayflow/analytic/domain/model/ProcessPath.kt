package com.diid.stayflow.analytic.domain.model

import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.ATE_ABORT
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.COMPLETE
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.SCHEDULE
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.START
import java.time.Instant

/**
 * Appends the BPMN path a case took, every draft carrying the case's [base] attributes. Drafts happen at the recorder
 * call's own time ([now]) unless [at] moved them earlier: back-dated facts (BPMN-04) are recorded in the order they
 * happened, so their times never decrease along the path.
 */
internal class ProcessPath(
    private val base: Map<String, Any?>,
    private val instances: MutableMap<String, String>,
    private val newInstanceId: () -> String,
    private val now: Instant,
) {
    val drafts = mutableListOf<ProcessEventDraft>()
    private var time: Instant? = null

    /** The drafts that follow happen at [instant]; at or after [now] they take the call's own time. */
    fun at(instant: Instant) {
        time = instant.takeIf { it.isBefore(now) }
    }

    /** The drafts that follow happen exactly at [instant], also at or after [now]: a step names the time it records. */
    fun exactly(instant: Instant) {
        time = instant
    }

    /** Gateways and events pass the token in one completed transition; [flow] is the one it came in by. */
    fun node(
        elementId: String,
        flow: String?,
        actorId: String?,
        attributes: Map<String, Any?> = emptyMap(),
    ) {
        drafts += draft(elementId, newInstance(elementId), COMPLETE, listOfNotNull(flow), actorId, attributes)
    }

    fun activity(
        elementId: String,
        flow: String,
        actorId: String?,
        attributes: Map<String, Any?> = emptyMap(),
    ) {
        start(elementId, flow, actorId, attributes)
        complete(elementId, actorId, attributes)
    }

    /** A new token waits at [elementId]; [flow] is the one it came in by, null when a boundary event started it. */
    fun schedule(
        elementId: String,
        flow: String?,
        actorId: String?,
        attributes: Map<String, Any?> = emptyMap(),
    ) {
        drafts += draft(elementId, newInstance(elementId), SCHEDULE, listOfNotNull(flow), actorId, attributes)
    }

    /** The token at [elementId] fails: the activity is interrupted and its instance ends without completing. */
    fun fail(
        elementId: String,
        actorId: String?,
        attributes: Map<String, Any?> = emptyMap(),
    ) {
        transition(elementId, ATE_ABORT, actorId, attributes)
    }

    fun start(
        elementId: String,
        flow: String,
        actorId: String?,
        attributes: Map<String, Any?> = emptyMap(),
    ) {
        drafts += draft(elementId, newInstance(elementId), START, listOf(flow), actorId, attributes)
    }

    fun complete(
        elementId: String,
        actorId: String?,
        attributes: Map<String, Any?> = emptyMap(),
    ) {
        drafts += draft(elementId, instance(elementId), COMPLETE, emptyList(), actorId, attributes)
    }

    /** START of a scheduled token, SUSPEND, RESUME, REASSIGN or PI_ABORT of the token already at [elementId]. */
    fun transition(
        elementId: String,
        lifecycle: ProcessLifecycle,
        actorId: String?,
        attributes: Map<String, Any?> = emptyMap(),
    ) {
        drafts += draft(elementId, instance(elementId), lifecycle, emptyList(), actorId, attributes)
    }

    private fun draft(
        elementId: String,
        instanceId: String,
        lifecycle: ProcessLifecycle,
        flows: List<String>,
        actorId: String?,
        attributes: Map<String, Any?>,
    ) = ProcessEventDraft(elementId, instanceId, lifecycle, flows, actorId, base + attributes, time)

    private fun instance(elementId: String): String {
        val instance = instances[elementId]
        analyticRequire(instance != null, AnalyticFailureKind.CONFLICT, "Process activity $elementId was never started")
        return instance!!
    }

    private fun newInstance(elementId: String) = newInstanceId().also { instances[elementId] = it }
}
