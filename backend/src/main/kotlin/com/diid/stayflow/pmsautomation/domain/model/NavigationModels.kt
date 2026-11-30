package com.diid.stayflow.pmsautomation.domain.model

import com.diid.stayflow.pmsautomation.domain.exception.NavigationFailure
import com.diid.stayflow.pmsautomation.domain.exception.NavigationFailureKind
import java.net.URI
import java.security.MessageDigest
import java.time.Instant

fun navigationHash(value: String): String =
    MessageDigest.getInstance("SHA-256").digest(value.toByteArray(Charsets.UTF_8)).joinToString("") {
        "%02x".format(it)
    }

data class NavigationActor(
    val type: String,
    val id: String,
    val accommodationId: String,
)

/**
 * What an actor may do with the hotel's PMS. Onboarding (learning the graph, saving and confirming a reading recipe)
 * is `property.pms_sync.onboard`; reading by the active recipe is the PMS sync permission
 * `property.pms_sync.realtime`, so the daily reading runs for whoever syncs the PMS without onboarding it.
 */
enum class NavigationPurpose { ONBOARD, READ }

/** The current actor and the purposes the hotel grants it (at least one). */
data class NavigationGrant(
    val actor: NavigationActor,
    val purposes: Set<NavigationPurpose>,
) {
    init {
        require(purposes.isNotEmpty())
    }

    /** The actor, when the hotel grants it [purpose]. */
    fun actorFor(purpose: NavigationPurpose): NavigationActor =
        if (purpose in purposes) actor else throw NavigationFailure("NAVIGATION_FORBIDDEN", NavigationFailureKind.FORBIDDEN)
}

/**
 * One run's actor and PMS origin. The actor owns the run (audit, idempotency); the graph
 * is shared by every actor of the accommodation on that origin, because the PMS screens
 * a receptionist and an owner reach are the same screens.
 */
data class NavigationScope(
    val actor: NavigationActor,
    val origin: String,
) {
    init {
        val uri = URI(origin)
        require(uri.scheme in setOf("https", "http") && !uri.host.isNullOrBlank())
        require(uri.rawUserInfo == null && uri.rawQuery == null && uri.rawFragment == null && uri.rawPath.orEmpty().isEmpty())
        require(origin.length <= 300)
    }

    val key: String get() = navigationHash(listOf(actor.accommodationId, origin).joinToString("\u0000"))
}

data class NavigationAction(
    val kind: String = "CLICK",
    val frameId: Int,
    val ref: String,
    val locator: String? = null,
) {
    init {
        require(locator == null || locator.length in 1..16000)
        require(kind in setOf("CLICK", "HOVER") && frameId >= 0 && ref.matches(Regex("(?:f[0-9]+)?e[0-9]+")))
    }
}

/**
 * A step of a run that did not happen as decided, kept with the run: [kind] `STALE_AFTER_GUARD` (an approved action
 * dropped because the page changed after Guard) or `EXECUTION_FAILED` (the browser could not run it). [reason] is a fixed
 * code, never page text; [source] is the page hash Guard approved the action on and [action] its key (`KIND:frame:ref`).
 */
data class NavigationInterruption(
    val kind: String,
    val reason: String,
    val source: String,
    val action: String,
) {
    init {
        require(source.matches(Regex("[0-9a-f]{64}")) && action.matches(Regex("(?:CLICK|HOVER):[0-9]+:(?:f[0-9]+)?e[0-9]+")))
        when (kind) {
            "STALE_AFTER_GUARD" -> require(reason in STALE_REASONS)

            // The extension names the browser's own `NAVIGATION_*` code, else UNKNOWN.
            "EXECUTION_FAILED" -> require(reason.matches(Regex("UNKNOWN|NAVIGATION_[A-Z_]{1,56}")))

            else -> throw IllegalArgumentException("Unknown interruption kind")
        }
    }

    companion object {
        const val MAX = 50
        val STALE_REASONS = setOf("SCREEN_CHANGED", "DOCUMENT_CHANGED", "TARGET_CHANGED", "TARGET_MISSING")
    }
}

data class CandidateAncestor(
    val role: String,
    val name: String,
)

/**
 * A control of an observed page. [place] is, for a control shown without a name or text (an icon button), its place
 * among its parent's controls of that kind ("3/4", disabled ones counted); empty otherwise. [enclosing] (the roles of
 * every element it lies in, at any depth) and [holds] (the roles of every element inside it, a row's selection box
 * aside: a checkbox alone in its first cell) are read by the server from the verified snapshot, never taken from the
 * client.
 */
data class NavigationCandidate(
    val frameId: Int,
    val ref: String,
    val role: String,
    val name: String,
    val ancestors: List<CandidateAncestor> = emptyList(),
    val text: String = "",
    val url: String = "",
    val selector: List<String>? = null,
    val attributes: Map<String, String> = emptyMap(),
    val place: String = "",
    val enclosing: Set<String> = emptySet(),
    val holds: Set<String> = emptySet(),
)

data class NavigationEvidence(
    val state: String,
    val canonical: String,
    val candidates: List<NavigationCandidate>,
    val screen: NavigationScreen,
) {
    init {
        require(canonical.length in 1..200_000 && state.matches(Regex("[0-9a-f]{64}")))
        require(navigationHash(canonical) == state)
        require(candidates.size <= 2000 && candidates.map { "${it.frameId}:${it.ref}" }.distinct().size == candidates.size)
        require(candidates.all { it.role.length <= 80 && it.name.length <= 2000 && it.ancestors.size <= 5 })
    }

    fun contains(action: NavigationAction): Boolean = candidates.any { it.frameId == action.frameId && it.ref == action.ref }
}

data class NavigationNode(
    val screen: NavigationScreen,
    val description: String,
) {
    init {
        require(description.length <= 1000)
    }
}

data class NavigationEdge(
    val source: String,
    val target: String,
    val action: NavigationAction,
)

data class NavigationGraph(
    val nodes: List<NavigationNode>,
    val edges: List<NavigationEdge>,
)

/**
 * A run's budget. [maxSteps], [maxModelCalls] and [maxObservations] are the fixed allowance; a run that reads a list
 * earns [recordSteps] more steps for each record it lists (opening and closing its detail, its share of the paging),
 * with the model calls and observations of those steps in the same proportion, up to [maxRunSteps] in all, so a large
 * catalog is not cut at the fixed allowance and no run is unbounded. The Extension spends it; the server holds a run
 * to the model calls of its ceiling ([maxRunModelCalls]).
 */
data class NavigationLimits(
    val maxSteps: Int = 80,
    val maxModelCalls: Int = 300,
    val maxDurationMs: Long = 600_000,
    val maxObservations: Int = 300,
    val maxContextChars: Int = 32_000,
    val recordSteps: Int = 3,
    val maxRunSteps: Int = 400,
) {
    init {
        require(maxSteps in 1..500 && maxModelCalls in 1..2000 && maxDurationMs in 1000..3_600_000)
        require(maxObservations in 1..2000 && maxContextChars in 1000..100_000)
        require(recordSteps in 0..10 && maxRunSteps in maxSteps..2000)
    }

    /** The model calls of a run at its step ceiling: [maxModelCalls] in proportion to [maxRunSteps], rounded up. */
    val maxRunModelCalls: Int get() = Math.ceilDiv(maxModelCalls.toLong() * maxRunSteps, maxSteps.toLong()).toInt()
}

/**
 * One navigation toward [goal]. [expect] lists what the goal screen shows (the records, columns or labels a caller
 * reads there); the decisions aimed at the goal weigh the observed screen against it ([NavigationDecisionKind.weighsGoal]).
 * A free-text goal has none.
 */
data class NavigationRun(
    val id: String,
    val scope: NavigationScope,
    val goal: String,
    val expect: List<String>,
    val expiresAt: Instant,
    val outcome: String? = null,
    /** The active recipe version a recipe run reads by; null for a run that learns with the model. */
    val recipe: Int? = null,
) {
    companion object {
        const val MAX_EXPECT = 12
        const val MAX_EXPECT_CHARS = 200

        /** A caller's expected facts: trimmed, none blank, at most [MAX_EXPECT] of at most [MAX_EXPECT_CHARS] each. */
        fun expect(values: List<String>): List<String> =
            values.map(String::trim).also { facts ->
                require(facts.size <= MAX_EXPECT && facts.all { it.length in 1..MAX_EXPECT_CHARS })
            }
    }
}

enum class NavigationDecisionKind {
    EXPLORE,
    FRONTIER,
    GUARD,
    JUDGE,
    GOAL,
    RECOVER,
    DESCRIBE,

    /** Which offered column, label or control of a learning run's screen shows one [RecipeField]. */
    FIELD,
    ;

    /**
     * Whether this decision is aimed at the goal and reads its expected facts. Guard and Judge decide whether one action
     * is safe and valid, never whether it reaches the goal, so the facts the goal screen shows are not theirs to weigh.
     */
    val weighsGoal: Boolean get() = this == EXPLORE || this == FRONTIER || this == GOAL
}

data class NavigationChoice(
    val id: String,
    val description: String,
)

data class NavigationQuestion(
    val requestId: String,
    val kind: NavigationDecisionKind,
    val source: NavigationEvidence,
    val target: NavigationEvidence?,
    val action: NavigationAction?,
    val choices: List<NavigationChoice>,
    val context: String,
    /** FIELD only: the field the question looks for. */
    val field: RecipeField? = null,
) {
    init {
        require(requestId.matches(Regex("[a-zA-Z0-9-]{1,100}")))
        require(choices.size <= 100 && choices.map { it.id }.distinct().size == choices.size)
        require(choices.all { it.id.length in 1..100 && it.description.length <= 4000 })
        if (kind in setOf(NavigationDecisionKind.GUARD, NavigationDecisionKind.JUDGE)) require(action != null && source.contains(action))
        if (kind == NavigationDecisionKind.JUDGE) require(target != null)
        require((kind == NavigationDecisionKind.FIELD) == (field != null))
        if (field != null) require(choices.isNotEmpty() && choices.none { it.id in setOf("NONE", "UNCERTAIN") })
    }

    /**
     * Whether [claimed] is the descriptor the source page gives the action's control ([NavigationTarget.of]): a stored
     * target whose strategy names another number of controls now is not this page's.
     */
    fun targets(claimed: NavigationTarget): Boolean {
        val element = action?.let { action -> source.candidates.find { it.frameId == action.frameId && it.ref == action.ref } }
        return element != null && NavigationTarget.of(element, source.candidates) == claimed
    }

    /** The run's expected facts this question reads: all of them when it is aimed at the goal, otherwise none. */
    fun goalFacts(expect: List<String>): List<String> = if (kind.weighsGoal) expect else emptyList()

    /**
     * What this question puts in front of a model, counted by the rule the Extension shares (navigationPromptChars in
     * sync-pms): context, goal, each expected fact it reads ([goalFacts]), each choice id and description plus 30, the
     * plain text fields of the action element and a fixed 3000 for instructions. It must stay within the run's context
     * limit.
     */
    fun promptChars(
        goal: String,
        expect: List<String>,
    ): Int {
        val element =
            action?.let { action -> source.candidates.find { it.frameId == action.frameId && it.ref == action.ref } }
        val elementChars =
            element?.let { item ->
                item.role.length + item.name.length + item.text.length + item.url.length +
                    item.ancestors.sumOf { it.role.length + it.name.length }
            } ?: 0
        return context.length + goal.length + goalFacts(expect).sumOf { it.length } +
            choices.sumOf { it.id.length + it.description.length + 30 } +
            elementChars +
            PROMPT_INSTRUCTION_CHARS
    }

    companion object {
        const val PROMPT_INSTRUCTION_CHARS = 3000
    }

    val identity: String get() =
        navigationHash(
            // A field is named only when asked for, so the identities of the other decisions stay as they were. `this.field`:
            // inside a getter, `field` alone is the getter's backing field.
            listOfNotNull(this.field?.name)
                .let { listOf(kind.name, source.state, target?.state, action?.toString(), choices.toString(), context) + it }
                .joinToString("\u0000"),
        )
}

data class NavigationAnswer(
    val answer: String,
    val probability: Double,
) {
    init {
        require(probability.isFinite() && probability in 0.0..1.0 && answer.length in 1..1000)
    }
}

data class StoredNavigationDecision(
    val id: String,
    val runId: String,
    val requestId: String,
    val identity: String,
    val kind: NavigationDecisionKind,
    val source: String,
    val target: String?,
    val sourceScreen: String,
    val targetScreen: String?,
    val action: NavigationAction?,
    val answer: NavigationAnswer?,
    /** For JUDGE: the Guard decision whose ticket approved the judged action. */
    val guardId: String? = null,
)

data class NavigationClaim(
    val decision: StoredNavigationDecision,
    val acquired: Boolean,
)
