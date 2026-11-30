package com.diid.stayflow.analytic.domain.model

import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire

enum class ProcessNodeKind(
    /** Work a token waits at: a person's step or a machine's. */
    val activity: Boolean = false,
    /** Work a person does; a machine step has no waiting of its own. */
    val human: Boolean = false,
    /** The token passes it in one instant by a decision: nothing here waits for the world. */
    val decision: Boolean = false,
    /** The token stays until something outside happens: a timer, a message, a first-come branch. */
    val wait: Boolean = false,
) {
    USER_TASK(activity = true, human = true),
    MANUAL_TASK(activity = true, human = true),
    SERVICE_TASK(activity = true),
    EXCLUSIVE_GATEWAY(decision = true),
    PARALLEL_GATEWAY,
    EVENT_BASED_GATEWAY(wait = true),
    START_EVENT,
    END_EVENT,
    INTERMEDIATE_CATCH_EVENT(wait = true),
    INTERMEDIATE_THROW_EVENT(decision = true),
    BOUNDARY_EVENT,
    ;

    /** Where a walk through the process ends: an activity waits for work, an end event closes the case. */
    val terminal: Boolean get() = activity || this == END_EVENT

    /** A token can be routed through it to a named target: a decision, or a wait that has already elapsed. */
    val routable: Boolean get() = decision || wait
}

/**
 * One flow node of a process. [lane] is the id of the lane that holds it, [attachedToRef] the activity a boundary event
 * is attached to, and [cancelActivity] whether that boundary event interrupts it.
 */
data class ProcessNode(
    val id: String,
    val kind: ProcessNodeKind,
    val lane: String? = null,
    val attachedToRef: String? = null,
    val cancelActivity: Boolean = true,
) {
    init {
        analyticRequire(id.isNotBlank(), AnalyticFailureKind.INVALID_INPUT, "Process node ID is required")
        analyticRequire(
            (kind == ProcessNodeKind.BOUNDARY_EVENT) == (attachedToRef != null),
            AnalyticFailureKind.INVALID_INPUT,
            "Only a boundary event is attached to an activity, and it always is",
        )
    }
}

data class ProcessFlow(
    val id: String,
    val sourceRef: String,
    val targetRef: String,
) {
    init {
        analyticRequire(
            listOf(id, sourceRef, targetRef).all { it.isNotBlank() },
            AnalyticFailureKind.INVALID_INPUT,
            "Process flow is incomplete",
        )
    }
}

/**
 * One version of one process: its nodes and sequence flows. A version is immutable once published, so a graph is read
 * once and kept.
 */
class ProcessGraph(
    val processId: String,
    val version: Int,
    nodes: List<ProcessNode>,
    val flows: List<ProcessFlow>,
) {
    private val byId = nodes.associateBy { it.id }
    private val leaving: Map<String, List<ProcessFlow>> = flows.groupBy { it.sourceRef }

    init {
        analyticRequire(
            processId.isNotBlank() && version > 0,
            AnalyticFailureKind.INVALID_INPUT,
            "Process graph needs its process and version",
        )
        analyticRequire(byId.size == nodes.size, AnalyticFailureKind.INVALID_INPUT, "Process node IDs must be unique")
        analyticRequire(
            flows.map { it.id }.toSet().size == flows.size,
            AnalyticFailureKind.INVALID_INPUT,
            "Process flow IDs must be unique",
        )
        analyticRequire(
            flows.all { it.sourceRef in byId && it.targetRef in byId },
            AnalyticFailureKind.INVALID_INPUT,
            "Process flows must join nodes of the process",
        )
        analyticRequire(
            nodes.all { it.attachedToRef == null || byId[it.attachedToRef]?.kind?.activity == true },
            AnalyticFailureKind.INVALID_INPUT,
            "A boundary event must be attached to an activity of the process",
        )
    }

    val nodes: Collection<ProcessNode> get() = byId.values

    fun node(id: String): ProcessNode? = byId[id]

    /** The flows that leave [nodeId], in the order the definition lists them. */
    fun outgoing(nodeId: String): List<ProcessFlow> = leaving[nodeId].orEmpty()

    /** The boundary events attached to [activityId] that interrupt it. */
    fun interruptingBoundaries(activityId: String): List<ProcessNode> =
        byId.values.filter { it.kind == ProcessNodeKind.BOUNDARY_EVENT && it.attachedToRef == activityId && it.cancelActivity }

    fun startEvents(): List<ProcessNode> = byId.values.filter { it.kind == ProcessNodeKind.START_EVENT }
}
