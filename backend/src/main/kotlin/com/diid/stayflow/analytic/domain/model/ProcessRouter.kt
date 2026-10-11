package com.diid.stayflow.analytic.domain.model

import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire

/** The sequence flows a token takes from one node to the next activity or end event; the last flow enters the target. */
internal class ProcessRoute(
    val flows: List<ProcessFlow>,
) {
    val target: String get() = flows.last().targetRef
}

/**
 * Finds the sequence flows between nodes. A route goes only through nodes a token passes without work (gateways and
 * events): it never skips an activity, so a step that is not next in the process is not found.
 */
internal class ProcessRouter(
    private val graph: ProcessGraph,
) {
    /**
     * The routes from [from] to [target] through routable nodes, at most two: a second one already makes the choice
     * ambiguous. Nodes that cannot lead to [target] are skipped, and a search past [BUDGET] flows is refused.
     */
    fun explicit(
        from: String,
        target: String,
    ): List<ProcessRoute> {
        val leading = leading(target)
        val found = mutableListOf<ProcessRoute>()
        var budget = BUDGET

        fun walk(
            node: String,
            visited: Set<String>,
            flows: List<ProcessFlow>,
        ) {
            for (flow in graph.outgoing(node)) {
                if (found.size > 1) return
                analyticRequire(--budget >= 0, AnalyticFailureKind.CONFLICT, "Process route from $from to $target is too complex")
                val to = flow.targetRef
                if (to == target) {
                    found += ProcessRoute(flows + flow)
                } else if (to in leading && to !in visited) {
                    walk(to, visited + to, flows + flow)
                }
            }
        }
        walk(from, setOf(from), emptyList())
        return found
    }

    /**
     * The ways from the activity [from] to the activity [target] that cross other activities too, each as the routes
     * between one activity and the next: the last one enters [target], and the activities between are where one route
     * ends and the next begins. Only decisions are passed, never a wait, since nothing proves a wait has elapsed. A way
     * is taken only if it goes through [via], when given. At most two are returned, a second one already makes the
     * choice ambiguous; a search past [BUDGET] flows is refused.
     */
    fun chains(
        from: String,
        target: String,
        via: String?,
    ): List<List<ProcessRoute>> {
        val leading = reaching(target)
        val found = mutableListOf<List<ProcessRoute>>()
        var budget = BUDGET

        fun walk(
            node: String,
            visited: Set<String>,
            flows: List<ProcessFlow>,
            done: List<ProcessRoute>,
        ) {
            for (flow in graph.outgoing(node)) {
                if (found.size > 1) return
                analyticRequire(--budget >= 0, AnalyticFailureKind.CONFLICT, "Process route from $from to $target is too complex")
                val to = flow.targetRef
                val reached = graph.node(to)!!
                val route = flows + flow
                if (to == target) {
                    if (via == null || via in visited) found += done + ProcessRoute(route)
                } else if (to in leading && to !in visited) {
                    when {
                        reached.kind.decision -> walk(to, visited + to, route, done)
                        reached.kind.activity -> walk(to, visited + to, emptyList(), done + ProcessRoute(route))
                    }
                }
            }
        }
        walk(from, setOf(from), emptyList(), emptyList())
        return found
    }

    /**
     * Every way on from [from] that needs no outside event: through decisions up to an activity or an end event, or to
     * a node the token would wait at. The last flow of a route tells where it ends; a route that ends at a waiting
     * node, a parallel gateway or a loop is a way that cannot be taken alone.
     */
    fun auto(from: String): List<ProcessRoute> {
        val found = mutableListOf<ProcessRoute>()

        fun walk(
            node: String,
            visited: Set<String>,
            flows: List<ProcessFlow>,
        ) {
            for (flow in graph.outgoing(node)) {
                analyticRequire(found.size < BUDGET, AnalyticFailureKind.CONFLICT, "Process routes from $from are too many")
                val route = flows + flow
                val to = graph.node(flow.targetRef)!!
                if (to.kind.decision && to.id !in visited && graph.outgoing(to.id).isNotEmpty()) {
                    walk(to.id, visited + to.id, route)
                } else {
                    found += ProcessRoute(route)
                }
            }
        }
        walk(from, setOf(from), emptyList())
        return found
    }

    /** The nodes from which [target] can be reached by any flows. */
    private fun reaching(target: String): Set<String> {
        val reverse = graph.flows.groupBy({ it.targetRef }, { it.sourceRef })
        val reached = mutableSetOf<String>()
        val queue = ArrayDeque(reverse[target].orEmpty())
        while (queue.isNotEmpty()) {
            val node = queue.removeFirst()
            if (reached.add(node)) queue.addAll(reverse[node].orEmpty())
        }
        return reached
    }

    /** The nodes a token can pass on its way to [target]. */
    private fun leading(target: String): Set<String> {
        val reverse = graph.flows.groupBy({ it.targetRef }, { it.sourceRef })
        val reached = mutableSetOf<String>()
        val queue = ArrayDeque(reverse[target].orEmpty())
        while (queue.isNotEmpty()) {
            val node = queue.removeFirst()
            if (node in reached || graph.node(node)?.kind?.routable != true) continue
            reached += node
            queue.addAll(reverse[node].orEmpty())
        }
        return reached
    }

    private companion object {
        const val BUDGET = 5_000
    }
}
