package com.diid.stayflow.analytic.domain.model

import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.ATE_ABORT
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.COMPLETE
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.SCHEDULE
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.START
import java.time.Instant

/**
 * Moves the one token of a case through its process as people and StayFlow report steps, and turns each step into the
 * events a BPMN conformance check needs. The walker knows nothing of any process: where the token may go comes from the
 * [graph] alone, and a step that does not fit it is a conflict, never a guess.
 *
 * - SCHEDULE and START of an activity pass the gateways and events between the last completed node and it, each as a
 *   COMPLETE with the flow it came in by, back-dated to when the token left that node. SCHEDULE carries the last
 *   flow; a START of a scheduled activity carries none, and a START of an unscheduled human activity records the
 *   SCHEDULE first. A machine activity's START carries the flow itself.
 * - COMPLETE ends the activity, then goes on to [ProcessStep.next], or without it to the only place the process leaves
 *   open. A human activity reached is scheduled, an end event reached completes, a machine activity reached is left
 *   to the START StayFlow records for it. When the process leaves several ways open and none is named, the token stays.
 * - A screen completes only what it started. A server fact is the one moment StayFlow knows, so its COMPLETE of an
 *   activity not started yet reaches it as a START of it would and begins it at that same moment, START and COMPLETE
 *   sharing it. When the token stands at another activity, the fact proves the people finished it and everything
 *   between: that activity completes (started first if it only waited), the activities after it each go through
 *   SCHEDULE, START and COMPLETE, and so does the requested one, all at the fact's moment. This needs one way from there
 *   to the requested activity, or the one through the step's [ProcessStep.via]; otherwise it is a conflict.
 * - The requested activity's events carry the actor. A node passed on the way carries it only in the lane of that
 *   activity, so a guest's declaration events and the end event stay nobody's.
 * - A wait does not elapse with the step that leaves for it. The token enters an event-based gateway and is held
 *   there, or stays before a catch event; the catch event and everything after it happen at the time of the step that
 *   reports the wait ending, while the nodes before it keep the time the token left its place.
 * - ATE_ABORT fails the activity through its interrupting boundary event, then goes on as COMPLETE does, with a new
 *   instance of the activity when the boundary loops back to it.
 *
 * Only one activity holds the token at a time: a parallel gateway is not routed, and a token standing elsewhere is a
 * conflict. [apply] can be called again for the next step of the same call; it sees the events it returned before.
 */
class ProcessTokenWalker(
    private val graph: ProcessGraph,
    history: List<ProcessEvent>,
    private val newInstanceId: () -> String,
) {
    private val router = ProcessRouter(graph)
    private val tokens =
        ProcessTokens(graph).also { state ->
            history.forEach { state.apply(it.elementId, it.elementInstanceId, it.lifecycle, it.occurredAt) }
        }

    fun apply(
        step: ProcessStep,
        origin: ProcessStepOrigin,
        actorId: String?,
        at: Instant,
    ): List<ProcessEventDraft> {
        analyticRequire(step.lifecycle in STEPS, AnalyticFailureKind.INVALID_INPUT, "Process lifecycle ${step.lifecycle} is not a step")
        analyticRequire(
            step.next == null || step.lifecycle == COMPLETE || step.lifecycle == ATE_ABORT,
            AnalyticFailureKind.INVALID_INPUT,
            "Only completing or aborting an activity names the next element",
        )
        analyticRequire(
            step.via == null || (step.lifecycle == COMPLETE && origin == ProcessStepOrigin.SERVER),
            AnalyticFailureKind.INVALID_INPUT,
            "Only a completion by a server fact names the element it went through",
        )
        val node = graph.node(step.elementId)
        analyticRequire(
            node != null && node.kind.activity && (origin == ProcessStepOrigin.SERVER || node.kind.human),
            AnalyticFailureKind.CONFLICT,
            "Process element ${step.elementId} takes no ${step.lifecycle} here",
        )
        analyticRequire(tokens.open, AnalyticFailureKind.CONFLICT, "Process case is closed")
        val path = ProcessPath(step.attributes, tokens.instances(), newInstanceId, at)
        val activity = node!!
        val actor = Actor(actorId, activity.lane)
        when (step.lifecycle) {
            SCHEDULE -> schedule(path, activity, actor, at)
            START -> start(path, activity, actor, at)
            COMPLETE -> complete(path, activity, step, actor, at, origin)
            else -> abort(path, activity, step.next, actor, at)
        }
        return path.drafts.toList().also { drafts ->
            drafts.forEach { tokens.apply(it.elementId, it.elementInstanceId, it.lifecycle, it.occurredAt!!) }
        }
    }

    private fun schedule(
        path: ProcessPath,
        activity: ProcessNode,
        actor: Actor,
        at: Instant,
    ) {
        requireNoOtherToken(activity.id, allowSame = false)
        val route = routeTo(activity.id)
        pass(path, route, actor, tokens.passTime(at), at)
        path.exactly(at)
        path.schedule(activity.id, route.flows.last().id, actor.id)
    }

    private fun start(
        path: ProcessPath,
        activity: ProcessNode,
        actor: Actor,
        at: Instant,
    ) {
        analyticRequire(
            tokens.standingAt(activity.id)?.started != true,
            AnalyticFailureKind.CONFLICT,
            "Process activity ${activity.id} already started",
        )
        begin(path, activity, actor, at)
    }

    /**
     * The activity starts at [at]: the token standing at it begins, or the activity is reached from the node the token
     * left, scheduled first when a person does it.
     */
    private fun begin(
        path: ProcessPath,
        activity: ProcessNode,
        actor: Actor,
        at: Instant,
    ) {
        requireNoOtherToken(activity.id, allowSame = true)
        if (tokens.standingAt(activity.id) != null) {
            path.exactly(at)
            path.transition(activity.id, START, actor.id)
            return
        }
        val route = routeTo(activity.id)
        val reached = pass(path, route, actor, tokens.passTime(at), at)
        if (activity.kind.human) {
            path.exactly(reached)
            path.schedule(activity.id, route.flows.last().id, actor.id)
            path.exactly(at)
            path.transition(activity.id, START, actor.id)
        } else {
            path.exactly(at)
            path.start(activity.id, route.flows.last().id, actor.id)
        }
    }

    private fun complete(
        path: ProcessPath,
        activity: ProcessNode,
        step: ProcessStep,
        actor: Actor,
        at: Instant,
        origin: ProcessStepOrigin,
    ) {
        if (tokens.standingAt(activity.id)?.started != true) {
            // A screen reports the moment it began a step. StayFlow's own fact knows only its own moment, which is both.
            analyticRequire(
                origin == ProcessStepOrigin.SERVER,
                AnalyticFailureKind.CONFLICT,
                "Process activity ${activity.id} is not started",
            )
            val behind = tokens.standing().values.filter { it.elementId != activity.id }
            if (tokens.standingAt(activity.id) == null && behind.size == 1) {
                catchUp(path, behind.single(), activity, step.via, actor, at)
            } else {
                begin(path, activity, actor, at)
            }
        } else {
            requireNoOtherToken(activity.id, allowSame = true)
        }
        val way = forward(listOf(activity.id), step.next, strict = false)
        path.exactly(at)
        path.complete(activity.id, actor.id)
        if (way != null) arrive(path, way.second, actor)
    }

    /**
     * The token waits at [behind], an activity before [activity] in the process, and a fact that happened now proves
     * the people did all of it: [behind] completes, started first if it only waited, the activities on the one way to
     * [activity] go through SCHEDULE, START and COMPLETE, and [activity] begins, every event at [at]. A way that is not
     * unique is a conflict and nothing is recorded.
     */
    private fun catchUp(
        path: ProcessPath,
        behind: ProcessTokens.Standing,
        activity: ProcessNode,
        via: String?,
        actor: Actor,
        at: Instant,
    ) {
        val ways = router.chains(behind.elementId, activity.id, via)
        analyticRequire(
            ways.isNotEmpty(),
            AnalyticFailureKind.CONFLICT,
            "Process element ${activity.id} does not follow ${behind.elementId}${via?.let { " through $it" }.orEmpty()}",
        )
        analyticRequire(
            ways.size == 1,
            AnalyticFailureKind.CONFLICT,
            "Process element ${activity.id} follows ${behind.elementId} by more than one way",
        )
        path.exactly(at)
        val waiting = graph.node(behind.elementId)!!
        if (!behind.started) path.transition(waiting.id, START, actor.onActivity(waiting))
        path.complete(waiting.id, actor.onActivity(waiting))
        ways.single().forEach { route ->
            route.flows.dropLast(1).forEach { path.node(it.targetRef, it.id, actor.on(it.targetRef)) }
            val entered = graph.node(route.target)!!
            val last = route.flows.last().id
            // The requested activity is the caller's to attribute, as when it begins without a catch-up.
            val who = if (entered.id == activity.id) actor.id else actor.onActivity(entered)
            if (entered.kind.human) {
                path.schedule(entered.id, last, who)
                path.transition(entered.id, START, who)
            } else {
                path.start(entered.id, last, who)
            }
            // The requested activity is left to complete as the step says; the ones before it complete here.
            if (entered.id != activity.id) path.complete(entered.id, who)
        }
    }

    private fun abort(
        path: ProcessPath,
        activity: ProcessNode,
        next: String?,
        actor: Actor,
        at: Instant,
    ) {
        analyticRequire(
            tokens.standingAt(activity.id)?.started == true,
            AnalyticFailureKind.CONFLICT,
            "Process activity ${activity.id} is not started",
        )
        requireNoOtherToken(activity.id, allowSame = true)
        val boundaries = graph.interruptingBoundaries(activity.id).map { it.id }
        analyticRequire(
            boundaries.isNotEmpty(),
            AnalyticFailureKind.CONFLICT,
            "Process activity ${activity.id} has no interrupting boundary event",
        )
        val (boundary, route) = forward(boundaries, next, strict = true)!!
        path.exactly(at)
        path.fail(activity.id, actor.id)
        // The boundary event is the activity's own: the person who goes back from it makes it happen.
        path.node(boundary, null, actor.id)
        arrive(path, route, actor)
    }

    /**
     * The way the token goes on from one of [sources]: the one route to [next], or without it the only route the
     * process leaves, if it ends at an activity or an end event. [strict] refuses a way that is not there; otherwise
     * the token just stays.
     */
    private fun forward(
        sources: List<String>,
        next: String?,
        strict: Boolean,
    ): Pair<String, ProcessRoute>? {
        if (next != null) {
            analyticRequire(
                graph.node(next)?.kind?.terminal == true,
                AnalyticFailureKind.CONFLICT,
                "Process element $next is no activity or end to go on to",
            )
            val ways = sources.flatMap { source -> router.explicit(source, next).map { source to it } }
            analyticRequire(ways.size == 1, AnalyticFailureKind.CONFLICT, "Process element $next is not the one way on")
            return ways.single()
        }
        val ways = sources.flatMap { source -> router.auto(source).map { source to it } }
        val only = ways.singleOrNull()?.takeIf { graph.node(it.second.target)!!.let { node -> node.kind.terminal || node.holdsToken } }
        analyticRequire(only != null || !strict, AnalyticFailureKind.CONFLICT, "Process next element must be named")
        return only
    }

    /**
     * The token has gone on along [route] at the step's own time. A wait on the way does not elapse with the step: the
     * token stops at the event-based gateway that holds it, or before a catch event that has not happened yet, and the
     * step that reports the wait ending goes on from there.
     */
    private fun arrive(
        path: ProcessPath,
        route: ProcessRoute,
        actor: Actor,
    ) {
        val waitAt = route.flows.indexOfFirst { graph.node(it.targetRef)!!.let { node -> node.holdsToken || node.kind == CATCH } }
        if (waitAt >= 0) {
            val held = if (graph.node(route.flows[waitAt].targetRef)!!.holdsToken) waitAt + 1 else waitAt
            route.flows.take(held).forEach { path.node(it.targetRef, it.id, actor.on(it.targetRef)) }
            return
        }
        val target = graph.node(route.target)!!
        if (!target.kind.human && target.kind.activity) return
        route.flows.dropLast(1).forEach { path.node(it.targetRef, it.id, actor.on(it.targetRef)) }
        val last = route.flows.last().id
        if (target.kind.human) path.schedule(target.id, last, actor.on(target.id)) else path.node(target.id, last, actor.on(target.id))
    }

    /**
     * The token passes the nodes between its place and a step's target. Decisions happen when the token leaves its place
     * ([passed]); a catch event happens when its wait ends, which is the step reporting it ([at]), and so does
     * everything after it. Returns the time the token reached the end of the route.
     */
    private fun pass(
        path: ProcessPath,
        route: ProcessRoute,
        actor: Actor,
        passed: Instant,
        at: Instant,
    ): Instant {
        var time = passed
        path.exactly(time)
        route.flows.dropLast(1).forEach {
            if (graph.node(it.targetRef)!!.kind == CATCH && time != at) {
                time = at
                path.exactly(time)
            }
            path.node(it.targetRef, it.id, actor.on(it.targetRef))
        }
        return time
    }

    private fun routeTo(target: String): ProcessRoute {
        val from = tokens.position
        analyticRequire(from != null, AnalyticFailureKind.CONFLICT, "Process case has not started")
        analyticRequire(!tokens.lost, AnalyticFailureKind.CONFLICT, "Process token is out of the process after a failed activity")
        val routes = router.explicit(from!!, target)
        analyticRequire(routes.isNotEmpty(), AnalyticFailureKind.CONFLICT, "Process element $target does not follow $from")
        analyticRequire(routes.size == 1, AnalyticFailureKind.CONFLICT, "Process element $target follows $from by more than one route")
        return routes.single()
    }

    private fun requireNoOtherToken(
        elementId: String,
        allowSame: Boolean,
    ) {
        val others = tokens.standing().values.filter { !allowSame || it.elementId != elementId }
        analyticRequire(
            others.isEmpty(),
            AnalyticFailureKind.CONFLICT,
            "Process token already stands at ${others.firstOrNull()?.elementId}",
        )
    }

    /**
     * Who does a step: [id] for the requested activity itself. A node the token passes on the way is the person's only
     * when it lies in the lane of that activity: what the other lanes do (a guest's declaration) is not the person's,
     * and an end event is the process closing, nobody's act.
     */
    private inner class Actor(
        val id: String?,
        private val lane: String?,
    ) {
        fun on(nodeId: String): String? {
            val node = graph.node(nodeId)!!
            return id.takeIf { node.kind != ProcessNodeKind.END_EVENT && node.lane == lane }
        }

        /** A person's activity of the lane is theirs; a machine's has nobody. */
        fun onActivity(node: ProcessNode): String? = on(node.id).takeIf { node.kind.human }
    }

    /** An event-based gateway is entered by the token, which stays there until one of its events happens. */
    private val ProcessNode.holdsToken: Boolean get() = kind == ProcessNodeKind.EVENT_BASED_GATEWAY

    private companion object {
        val STEPS = setOf(SCHEDULE, START, COMPLETE, ATE_ABORT)
        val CATCH = ProcessNodeKind.INTERMEDIATE_CATCH_EVENT
    }
}
