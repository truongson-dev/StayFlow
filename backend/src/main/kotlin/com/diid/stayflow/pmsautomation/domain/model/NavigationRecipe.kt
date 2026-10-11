package com.diid.stayflow.pmsautomation.domain.model

import com.diid.stayflow.pmsautomation.domain.exception.NavigationFailure
import com.diid.stayflow.pmsautomation.domain.exception.NavigationFailureKind

/**
 * A reading recipe (Jev P4): how StayFlow reads one hotel's catalog from its PMS. Jev learns it once per hotel and PMS
 * origin with the model; a person who may onboard the PMS confirms it; afterwards a recipe run reads the PMS by code.
 *
 * Each section names the goal a navigation run reaches, the screen it arrives on, the screen its route starts from
 * with the address it was observed at (the Extension opens it first) and how the arrived screen is read. The routes are learned edges,
 * copied from the graph when the recipe is saved, so a later relearned edge does not change a confirmed recipe.
 * In-screen actions (a table's next page) are allowed on their section's screen only. How a screen is read
 * (`read`) is the Extension's business; the server keeps it as bounded JSON text. The recipe's screens are copied
 * too: a recipe run's graph is the recipe alone, whatever the shared graph learns later.
 *
 * The server answers every decision of a recipe run from the confirmed recipe, without a model (see [settle]):
 * only the recipe's actions are approved, only its edges' targets count as arrived, and anything else is drift.
 */
data class NavigationRecipe(
    val version: Int,
    val status: RecipeStatus,
    val body: RecipeBody,
)

enum class RecipeStatus { DRAFT, ACTIVE, RETIRED }

enum class RecipeSectionName { HOTEL_INFO, ROOM_TYPES, ROOMS }

/**
 * A field a learning run looks for on a section's screen, in the server's own words: each FIELD question asks for
 * exactly one field ([meaning]), so a client cannot reword what the model is asked. The names are the fields the
 * Property catalog import takes; [LIST_TOTAL], [NEXT_PAGE] and [PAGE_SIZE] find how a list proves it was read whole.
 */
enum class RecipeField(
    val meaning: String,
) {
    HOTEL_ADDRESS("the hotel's postal address"),
    HOTEL_CURRENCY("the currency the PMS keeps its prices in"),
    ROOM_TYPE_NAME("the name of each room type (room class)"),
    ROOM_TYPE_CODE("the short code of each room type, other than its name"),
    ROOM_TYPE_STANDARD_ADULTS("the standard number of adults of the room type"),
    ROOM_TYPE_MAX_ADULTS("the most adults one room of the room type takes (its maximum capacity in adults)"),
    ROOM_TYPE_STANDARD_CHILDREN("the standard number of children of the room type"),
    ROOM_TYPE_MAX_CHILDREN("the most children one room of the room type takes (its maximum capacity in children)"),
    ROOM_NAME("the name or number of each room"),
    ROOM_CODE("the short code of each room, other than its name"),
    ROOM_TYPE("the room type (room class) each room belongs to"),
    ROOM_FLOOR("the floor or area each room is on"),
    ROOM_STATUS("the status of each room (vacant, occupied, dirty, out of order)"),
    LIST_TOTAL("the number of records the whole list holds, across all its pages"),
    NEXT_PAGE(
        "the control that opens the next page of this list (a pager's icon buttons have no name: they show their place " +
            "in their group, such as first, previous, next and last, and whether the page disables them)",
    ),
    PAGE_SIZE(
        "how many records one page of this list shows at most (a page-size selector or label, such as 'N per page'), " +
            "not how many records the whole list holds",
    ),
}

/**
 * Why a recipe run left its recipe: a screen the recipe does not know (exact screen identity), an action it does not
 * take there, an arrival elsewhere than its route leads, an action whose target no longer names the same single control
 * on the page, or a decision the recipe never makes (Explore, Recover).
 */
enum class RecipeDrift { SCREEN_UNKNOWN, ACTION_UNKNOWN, ARRIVAL_UNEXPECTED, TARGET_CHANGED, DECISION_UNEXPECTED }

/** Stops a recipe run: it left its recipe for [reason], so a person helps Jev relearn the broken part. */
fun recipeDrift(reason: RecipeDrift): Nothing =
    throw NavigationFailure("NAVIGATION_RECIPE_DRIFT", NavigationFailureKind.CONFLICT, reason.name)

data class RecipeAction(
    val kind: String,
    val locator: String,
) {
    init {
        require(kind in setOf("CLICK", "HOVER") && locator.length in 1..16000)
    }
}

data class RecipeSection(
    val name: RecipeSectionName,
    val goal: String,
    val expect: List<String>,
    val entry: String,
    /** Where the entry screen was observed (origin, path and hash route, no query): the Extension opens it to start. */
    val entryUrl: String,
    val screen: String,
    val read: String,
    val actions: List<RecipeAction> = emptyList(),
) {
    init {
        require(goal.isNotBlank() && goal.length <= 1000 && goal == goal.trim())
        require(expect == NavigationRun.expect(expect))
        require(listOf(entry, screen).all { it.matches(SCREEN_ID) })
        require(entryUrl.length in 1..2000 && '?' !in entryUrl)
        require(read.length in 2..MAX_READ_CHARS && read.startsWith("{"))
        require(actions.size <= MAX_ACTIONS && actions.distinct().size == actions.size)
    }

    companion object {
        const val MAX_READ_CHARS = 20_000
        const val MAX_ACTIONS = 4
    }
}

data class RecipeBody(
    val sections: List<RecipeSection>,
    val screens: List<NavigationNode>,
    val routes: List<NavigationEdge>,
) {
    init {
        require(screens.size <= MAX_ROUTES + 1 && screens.map { it.screen.id }.distinct().size == screens.size)
        val known = screens.map { it.screen.id }.toSet()
        require(sections.all { it.entry in known && it.screen in known } && routes.all { it.source in known && it.target in known })
        // The entry address is the entry screen's: opening it shows that screen's route.
        sections.forEach { section ->
            require(NavigationScreen.route(section.entryUrl) == screens.first { it.screen.id == section.entry }.screen.route)
        }
        require(sections.isNotEmpty() && sections.map { it.name }.distinct().size == sections.size)
        require(sections.map { it.goal }.distinct().size == sections.size)
        require(routes.size <= MAX_ROUTES && routes.distinct().size == routes.size)
        require(routes.all { it.action.locator != null && it.source != it.target })
        // Every section's screen is reachable from its entry screen over the recipe's own routes.
        sections.forEach { section -> require(section.screen in reachable(section.entry)) }
    }

    private fun reachable(from: String): Set<String> {
        val seen = mutableSetOf(from)
        val queue = ArrayDeque(listOf(from))
        while (queue.isNotEmpty()) {
            val screen = queue.removeFirst()
            routes.filter { it.source == screen && seen.add(it.target) }.forEach { queue.add(it.target) }
        }
        return seen
    }

    /** Binds the confirmed content: a person confirms exactly this hash. */
    fun hash(): String =
        navigationHash(
            listOf(
                sections.joinToString("\u0001") { section ->
                    listOf(
                        section.name.name,
                        section.goal,
                        section.expect.joinToString("\u0002"),
                        section.entry,
                        section.entryUrl,
                        section.screen,
                        section.read,
                    ).plus(section.actions.map { "${it.kind}\u0002${it.locator}" })
                        .joinToString("\u0000")
                },
                screens.joinToString("\u0001") { it.screen.id },
                routes.joinToString("\u0001") { listOf(it.source, it.target, it.action.kind, it.action.locator).joinToString("\u0000") },
            ).joinToString("\u0003"),
        )

    fun section(goal: String): RecipeSection? = sections.find { it.goal == goal }

    /**
     * The answer a recipe run gets without a model; a question that leaves the recipe is drift ([RecipeDrift]). A
     * data-changing control is refused before this ([NavigationSafety]), so an approval here never covers one.
     * - GOAL: YES on the section's screen, NO on any other screen of its route.
     * - FRONTIER: the section's screen, when it is among the screens offered to head for.
     * - GUARD: YES for a route edge's action from the source screen, or one of the section's in-screen actions there.
     * - JUDGE: VALID when the action arrived where the recipe says (an edge's target, or the same screen for an in-screen
     *   action); an exactly unchanged page is NO_PROGRESS, settled before this.
     */
    fun settle(
        section: RecipeSection,
        question: NavigationQuestion,
    ): NavigationAnswer {
        val source = question.source.screen.id
        val known = screens.map { it.screen.id }
        if (source !in known) recipeDrift(RecipeDrift.SCREEN_UNKNOWN)
        val action = question.action
        val edges = routes.filter { edge -> action != null && edge.source == source && edge.action.sameTarget(action) }
        val inScreen =
            source == section.screen && action != null && section.actions.any { it.kind == action.kind && it.locator == action.locator }
        return when (question.kind) {
            NavigationDecisionKind.GOAL -> {
                NavigationAnswer(if (source == section.screen) "YES" else "NO", 1.0)
            }

            NavigationDecisionKind.FRONTIER -> {
                if (question.choices.none { it.id == section.screen }) recipeDrift(RecipeDrift.DECISION_UNEXPECTED)
                NavigationAnswer(section.screen, 1.0)
            }

            NavigationDecisionKind.GUARD -> {
                if (edges.isEmpty() && !inScreen) recipeDrift(RecipeDrift.ACTION_UNKNOWN)
                NavigationAnswer("YES", 1.0)
            }

            NavigationDecisionKind.JUDGE -> {
                val arrived = question.target!!.screen.id
                if (edges.none { it.target == arrived } && !(inScreen && arrived == section.screen)) {
                    recipeDrift(if (arrived in known) RecipeDrift.ARRIVAL_UNEXPECTED else RecipeDrift.SCREEN_UNKNOWN)
                }
                NavigationAnswer("VALID", 1.0)
            }

            else -> {
                recipeDrift(RecipeDrift.DECISION_UNEXPECTED)
            }
        }
    }

    companion object {
        const val MAX_ROUTES = 60

        /**
         * A recipe from the learned [graph]: each section's route is the shortest path of learned edges from its entry
         * screen to its screen (the most recently learned edge first), copied with the screens it passes.
         */
        fun of(
            sections: List<RecipeSection>,
            graph: NavigationGraph,
        ): RecipeBody {
            val nodes = graph.nodes.associateBy { it.screen.id }
            val routes = LinkedHashSet<NavigationEdge>()
            sections.forEach { section -> routes += path(graph.edges, section.entry, section.screen) }
            val ids = LinkedHashSet<String>()
            sections.forEach { ids += listOf(it.entry, it.screen) }
            routes.forEach { ids += listOf(it.source, it.target) }
            val screens = ids.map { nodes[it] ?: throw NavigationFailure("NAVIGATION_RECIPE_UNREACHABLE", NavigationFailureKind.CONFLICT) }
            return RecipeBody(sections, screens, routes.toList())
        }

        private fun path(
            edges: List<NavigationEdge>,
            from: String,
            to: String,
        ): List<NavigationEdge> {
            val via = mutableMapOf<String, NavigationEdge?>(from to null)
            val queue = ArrayDeque(listOf(from))
            while (queue.isNotEmpty() && to !in via) {
                val screen = queue.removeFirst()
                for (edge in edges) {
                    if (edge.source != screen || edge.action.locator == null || edge.target in via) continue
                    via[edge.target] = edge
                    queue.add(edge.target)
                }
            }
            if (to !in via) throw NavigationFailure("NAVIGATION_RECIPE_UNREACHABLE", NavigationFailureKind.CONFLICT)
            return generateSequence(via[to]) { via[it.source] }.toList().reversed()
        }
    }
}

private val SCREEN_ID = Regex("[0-9a-f]{64}")

private fun NavigationAction.sameTarget(other: NavigationAction) = kind == other.kind && locator != null && locator == other.locator
