package com.diid.stayflow.analytic.domain.model

import java.time.Instant

/**
 * Where the token of one case stands, folded from the facts recorded so far. A token stands at an activity from its
 * SCHEDULE or START until it completes or fails; the case sits at the node it last completed, and is closed once an end
 * event completed or the case was aborted.
 */
internal class ProcessTokens(
    private val graph: ProcessGraph,
) {
    class Standing(
        val elementId: String,
        val started: Boolean,
    )

    private val standing = linkedMapOf<String, Standing>()

    /** The node the token last completed; null before the case started. */
    var position: String? = null
        private set
    private var positionAt: Instant? = null

    /** The token failed out of an activity and has not completed a node since, so it has no place in the graph. */
    var lost = false
        private set
    var open = true
        private set
    var latest: Instant? = null
        private set

    fun apply(
        elementId: String,
        instanceId: String,
        lifecycle: ProcessLifecycle,
        at: Instant,
    ) {
        latest = latest?.let { maxOf(it, at) } ?: at
        when (lifecycle) {
            ProcessLifecycle.SCHEDULE -> {
                standing[instanceId] = Standing(elementId, false)
            }

            ProcessLifecycle.START -> {
                standing[instanceId] = Standing(elementId, true)
            }

            ProcessLifecycle.COMPLETE -> {
                standing.remove(instanceId)
                position = elementId
                positionAt = at
                lost = false
                if (graph.node(elementId)?.kind == ProcessNodeKind.END_EVENT) open = false
            }

            ProcessLifecycle.ATE_ABORT, ProcessLifecycle.WITHDRAW -> {
                standing.remove(instanceId)
                lost = true
            }

            ProcessLifecycle.PI_ABORT -> {
                open = false
            }

            else -> {
                Unit
            }
        }
    }

    fun standing(): Map<String, Standing> = standing

    fun standingAt(elementId: String): Standing? = standing.values.firstOrNull { it.elementId == elementId }

    /** The instance ID each standing activity has, as [ProcessPath] reuses them. */
    fun instances(): MutableMap<String, String> = standing.entries.associateTo(mutableMapOf()) { it.value.elementId to it.key }

    /** Gateways passed after a completion happen right after it; later facts only move that to their time, never past [at]. */
    fun passTime(at: Instant): Instant = minOf(maxOf(positionAt ?: at, latest ?: at), at)
}
