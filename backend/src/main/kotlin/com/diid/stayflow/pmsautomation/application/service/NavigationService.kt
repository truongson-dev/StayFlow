package com.diid.stayflow.pmsautomation.application.service

import com.diid.stayflow.pmsautomation.application.command.NavigationActionCommand
import com.diid.stayflow.pmsautomation.application.command.NavigationDecisionCommand
import com.diid.stayflow.pmsautomation.application.command.NavigationEvidenceCommand
import com.diid.stayflow.pmsautomation.application.command.NavigationInterruptionCommand
import com.diid.stayflow.pmsautomation.application.command.NavigationLearnCommand
import com.diid.stayflow.pmsautomation.application.port.inbound.NavigationUseCase
import com.diid.stayflow.pmsautomation.application.port.outbound.NavigationAccess
import com.diid.stayflow.pmsautomation.application.port.outbound.NavigationDecisionModel
import com.diid.stayflow.pmsautomation.application.port.outbound.NavigationDescriptionModel
import com.diid.stayflow.pmsautomation.application.result.NavigationActionResult
import com.diid.stayflow.pmsautomation.application.result.NavigationDecisionResult
import com.diid.stayflow.pmsautomation.application.result.NavigationDescriptionResult
import com.diid.stayflow.pmsautomation.application.result.NavigationEdgeResult
import com.diid.stayflow.pmsautomation.application.result.NavigationGraphResult
import com.diid.stayflow.pmsautomation.application.result.NavigationLimitsResult
import com.diid.stayflow.pmsautomation.application.result.NavigationNodeResult
import com.diid.stayflow.pmsautomation.application.result.NavigationRunResult
import com.diid.stayflow.pmsautomation.domain.exception.NavigationFailure
import com.diid.stayflow.pmsautomation.domain.exception.NavigationFailureKind
import com.diid.stayflow.pmsautomation.domain.model.CandidateAncestor
import com.diid.stayflow.pmsautomation.domain.model.GuardBar
import com.diid.stayflow.pmsautomation.domain.model.NavigationAction
import com.diid.stayflow.pmsautomation.domain.model.NavigationAnswer
import com.diid.stayflow.pmsautomation.domain.model.NavigationCandidate
import com.diid.stayflow.pmsautomation.domain.model.NavigationChoice
import com.diid.stayflow.pmsautomation.domain.model.NavigationDecisionKind
import com.diid.stayflow.pmsautomation.domain.model.NavigationEdge
import com.diid.stayflow.pmsautomation.domain.model.NavigationEvidence
import com.diid.stayflow.pmsautomation.domain.model.NavigationInterruption
import com.diid.stayflow.pmsautomation.domain.model.NavigationLimits
import com.diid.stayflow.pmsautomation.domain.model.NavigationNode
import com.diid.stayflow.pmsautomation.domain.model.NavigationPurpose
import com.diid.stayflow.pmsautomation.domain.model.NavigationQuestion
import com.diid.stayflow.pmsautomation.domain.model.NavigationRecipe
import com.diid.stayflow.pmsautomation.domain.model.NavigationRun
import com.diid.stayflow.pmsautomation.domain.model.NavigationSafety
import com.diid.stayflow.pmsautomation.domain.model.NavigationScope
import com.diid.stayflow.pmsautomation.domain.model.NavigationScreen
import com.diid.stayflow.pmsautomation.domain.model.NavigationTarget
import com.diid.stayflow.pmsautomation.domain.model.RecipeDrift
import com.diid.stayflow.pmsautomation.domain.model.RecipeField
import com.diid.stayflow.pmsautomation.domain.model.RecipeSection
import com.diid.stayflow.pmsautomation.domain.model.RecipeStatus
import com.diid.stayflow.pmsautomation.domain.model.StoredNavigationDecision
import com.diid.stayflow.pmsautomation.domain.model.navigationHash
import com.diid.stayflow.pmsautomation.domain.model.recipeDrift
import com.diid.stayflow.pmsautomation.domain.port.outbound.NavigationRepository
import java.security.SecureRandom
import java.time.Clock
import java.time.Duration
import java.util.Base64

class NavigationService(
    private val access: NavigationAccess,
    private val store: NavigationRepository,
    private val decisions: NavigationDecisionModel,
    private val descriptions: NavigationDescriptionModel,
    private val clock: Clock,
    private val limits: NavigationLimits,
    private val ticketTtl: Duration = Duration.ofMinutes(3),
) : NavigationUseCase {
    private val random = SecureRandom()

    /** The actor's run [id]: a recipe run reads the PMS, any other run learns it, each under its own permission. */
    private fun run(
        accommodationId: String,
        id: String,
    ): NavigationRun {
        val grant = access.current(accommodationId)
        val run = store.run(grant.actor, id)
        grant.actorFor(if (run.recipe != null) NavigationPurpose.READ else NavigationPurpose.ONBOARD)
        return run
    }

    private fun active(
        accommodationId: String,
        id: String,
    ): NavigationRun {
        val run = run(accommodationId, id)
        if (run.outcome != null ||
            !clock.instant().isBefore(run.expiresAt)
        ) {
            throw NavigationFailure("NAVIGATION_RUN_ENDED", NavigationFailureKind.CONFLICT)
        }
        return run
    }

    /** The recipe a recipe run reads by and the run's section of it. */
    private fun recipe(run: NavigationRun): Pair<NavigationRecipe, RecipeSection>? {
        val version = run.recipe ?: return null
        val recipe = store.recipe(run.scope, version)!!
        return recipe to recipe.body.section(run.goal)!!
    }

    override fun start(
        accommodationId: String,
        origin: String,
        goal: String,
        expect: List<String>,
        requestId: String,
        recipe: Int?,
    ): NavigationRunResult {
        require(goal.isNotBlank() && goal.length <= 1000 && requestId.matches(Regex("[a-zA-Z0-9-]{1,100}")))
        val actor = access.current(accommodationId).actorFor(if (recipe != null) NavigationPurpose.READ else NavigationPurpose.ONBOARD)
        val scope = NavigationScope(actor, origin)
        // A recipe run reads by the active recipe the client holds: a recipe confirmed since then is a conflict, and the
        // goal must be one of its sections, with the facts the recipe expects.
        if (recipe != null) {
            val active = store.recipe(scope, recipe)
            if (active?.status != RecipeStatus.ACTIVE) throw NavigationFailure("NAVIGATION_RECIPE_CHANGED", NavigationFailureKind.CONFLICT)
            require(active.body.section(goal.trim())?.expect == NavigationRun.expect(expect))
        }
        val run =
            store.create(
                scope,
                goal.trim(),
                NavigationRun.expect(expect),
                requestId,
                clock.instant().plusMillis(limits.maxDurationMs),
                recipe,
            )
        return NavigationRunResult(
            run.id,
            run.goal,
            run.expect,
            NavigationLimitsResult(
                limits.maxSteps,
                limits.maxModelCalls,
                limits.maxDurationMs,
                limits.maxObservations,
                limits.maxContextChars,
                limits.recordSteps,
                limits.maxRunSteps,
            ),
            run.recipe,
        )
    }

    override fun graph(
        accommodationId: String,
        runId: String,
    ): NavigationGraphResult {
        val run = active(accommodationId, runId)
        // A recipe run knows the recipe's screens and routes only.
        recipe(run)?.let { (recipe, _) ->
            return NavigationGraphResult(recipe.body.screens.map(::nodeResult), recipe.body.routes.map(::edgeResult))
        }
        val graph = store.graph(run.scope)
        return NavigationGraphResult(graph.nodes.map(::nodeResult), graph.edges.map(::edgeResult))
    }

    override fun describe(
        accommodationId: String,
        runId: String,
        command: NavigationEvidenceCommand,
        previous: String?,
    ): NavigationDescriptionResult {
        val evidence = evidence(command)
        require(previous == null || previous.length <= 1000)
        val run = active(accommodationId, runId)
        // A recipe run calls no model: it knows the recipe's screens, as described when the recipe was learned.
        recipe(run)?.let { (recipe, _) ->
            val known =
                recipe.body.screens.find { it.screen.id == evidence.screen.id && it.description.isNotBlank() }
                    ?: recipeDrift(RecipeDrift.SCREEN_UNKNOWN)
            return NavigationDescriptionResult(nodeResult(known), charged = false)
        }
        // Descriptions name the shared screen; the first observation of it is described once.
        val existing = store.node(run.scope, evidence.screen.id)
        if (existing != null && existing.description.isNotBlank()) return NavigationDescriptionResult(nodeResult(existing), charged = false)
        val question =
            NavigationQuestion(
                "describe-${evidence.screen.id}",
                NavigationDecisionKind.DESCRIBE,
                evidence,
                null,
                null,
                emptyList(),
                previous.orEmpty(),
            )
        val claim = store.claim(run, question, limits.maxRunModelCalls)
        val answer =
            if (claim.acquired) {
                try {
                    val description = descriptions.describe(evidence, previous).trim()
                    require(description.isNotBlank() && description.length <= 1000)
                    store.answer(run, claim.decision.id, NavigationAnswer(description, 1.0)).answer!!
                } catch (error: Exception) {
                    store.fail(run, claim.decision.id)
                    throw NavigationFailure("NAVIGATION_MODEL_UNAVAILABLE", NavigationFailureKind.UNAVAILABLE)
                }
            } else {
                claim.decision.answer ?: throw NavigationFailure("NAVIGATION_REQUEST_BUSY", NavigationFailureKind.CONFLICT)
            }
        return NavigationDescriptionResult(nodeResult(store.describe(run, NavigationNode(evidence.screen, answer.answer))), charged = true)
    }

    override fun decide(
        accommodationId: String,
        runId: String,
        command: NavigationDecisionCommand,
    ): NavigationDecisionResult {
        val question =
            NavigationQuestion(
                command.requestId,
                NavigationDecisionKind.valueOf(
                    command.kind,
                ),
                evidence(command.source),
                command.target?.let(::evidence),
                command.action?.let(::action),
                command.choices.map {
                    NavigationChoice(it.id, it.description)
                },
                command.context,
                command.field?.let(RecipeField::valueOf),
            )
        require(question.kind != NavigationDecisionKind.DESCRIBE && question.context.length <= limits.maxContextChars)
        val run = active(accommodationId, runId)
        require(question.promptChars(run.goal, run.expect) <= limits.maxContextChars)
        // An action's target must be the descriptor this page gives its control; a recipe run whose stored target is
        // not has left its recipe.
        command.actionTarget?.let { claimed ->
            if (!question.targets(NavigationTarget(claimed.role, claimed.strategies))) {
                if (run.recipe != null) recipeDrift(RecipeDrift.TARGET_CHANGED)
                throw IllegalArgumentException("The action's target is not this page's")
            }
        }
        // A Judge judges one approved action: the Guard's ticket names it, and only that Guard's
        // judged transition can be learned. Without a live ticket nothing is judged or learned.
        val guardId =
            if (question.kind == NavigationDecisionKind.JUDGE) {
                command.ticket
                    ?.takeIf { it.length in 1..200 }
                    ?.let { store.approval(run, navigationHash(it), question.source.state, question.action!!, clock.instant()) }
                    ?: throw NavigationFailure("NAVIGATION_UNAPPROVED_ACTION", NavigationFailureKind.CONFLICT)
            } else {
                null
            }
        // Answered here without the model, so none spends the run's model calls: a refused Guard, the Judge of an action
        // after which the page is exactly the same, every decision of a recipe run, which the recipe answers or which
        // leaves the recipe (drift), and the goal check and Judges on the list a run reads ([reading]).
        val settled =
            when {
                question.kind == NavigationDecisionKind.GUARD && refused(question) -> {
                    NavigationAnswer("NO", 1.0)
                }

                question.kind == NavigationDecisionKind.JUDGE && question.source.state == question.target?.state -> {
                    NavigationAnswer("NO_PROGRESS", 1.0)
                }

                else -> {
                    recipe(run)?.let { (recipe, section) -> recipe.body.settle(section, question) } ?: reading(run, question)
                }
            }
        val claim = store.claim(run, question, limits.maxRunModelCalls, guardId, charged = settled == null)
        val decision =
            if (claim.acquired) {
                try {
                    val answer = settled ?: decisions.decide(run.goal, question.goalFacts(run.expect), question, bar(run, question))
                    val allowed =
                        when (question.kind) {
                            NavigationDecisionKind.GUARD, NavigationDecisionKind.GOAL -> setOf("YES", "NO", "UNCERTAIN")
                            NavigationDecisionKind.JUDGE -> setOf("VALID", "NO_PROGRESS", "FAIL", "UNCERTAIN")
                            else -> question.choices.map { it.id }.toSet() + setOf("NONE", "UNCERTAIN")
                        }
                    require(answer.answer in allowed)
                    store.answer(run, claim.decision.id, answer)
                } catch (error: Exception) {
                    store.fail(run, claim.decision.id)
                    throw NavigationFailure("NAVIGATION_MODEL_UNAVAILABLE", NavigationFailureKind.UNAVAILABLE)
                }
            } else {
                claim.decision
            }
        val answer = decision.answer ?: throw NavigationFailure("NAVIGATION_REQUEST_BUSY", NavigationFailureKind.CONFLICT)
        return NavigationDecisionResult(
            decision.id,
            decision.requestId,
            decision.source,
            decision.kind.name,
            answer.answer,
            answer.probability,
            if (decision.kind == NavigationDecisionKind.GUARD && answer.answer == "YES") ticket(run, decision) else null,
            charged = settled == null,
        )
    }

    /**
     * The list a run reads is the screen where it found its goal and read a field ([NavigationRepository.listRead]).
     * While it is read, the reader's own actions there (the next page, a record's detail opened and closed again) are
     * judged by where they arrive, as a recipe judges its in-screen actions: the goal check on that screen is YES and
     * an action that stays on it is VALID, without the model. The reader then checks what the page lists (the same
     * records, the detail under the record it opened, a page not read yet) and stops the run on anything else. An
     * action that leaves the screen is asked as before; staying on one screen never learns an edge.
     */
    private fun reading(
        run: NavigationRun,
        question: NavigationQuestion,
    ): NavigationAnswer? {
        val screen = question.source.screen.id
        val answer =
            when (question.kind) {
                NavigationDecisionKind.GOAL -> "YES"
                NavigationDecisionKind.JUDGE -> "VALID".takeIf { question.target!!.screen.id == screen }
                else -> null
            }
        return answer?.takeIf { store.listRead(run, screen) }?.let { NavigationAnswer(it, 1.0) }
    }

    /** Data-changing controls are refused here, before the model and whatever the client Guard decided. */
    private fun refused(question: NavigationQuestion): Boolean {
        val action = question.action!!
        return NavigationSafety.refuses(action, element(question))
    }

    /** The bar a Guard's YES must clear, decided here from the verified page and this run's own decisions. */
    private fun bar(
        run: NavigationRun,
        question: NavigationQuestion,
    ): GuardBar? {
        if (question.kind != NavigationDecisionKind.GUARD) return null
        return NavigationSafety.bar(question.action!!, element(question)) { store.listRead(run, question.source.screen.id) }
    }

    private fun element(question: NavigationQuestion): NavigationCandidate {
        val action = question.action!!
        return question.source.candidates.single { it.frameId == action.frameId && it.ref == action.ref }
    }

    /**
     * Each Guard approval returns a fresh random ticket; only its hash is stored, valid for [ticketTtl]. A retried Guard
     * request gets a new ticket and the old one stops working.
     */
    private fun ticket(
        run: NavigationRun,
        decision: StoredNavigationDecision,
    ): String {
        val ticket = Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(32).also(random::nextBytes))
        store.ticket(run, decision.id, navigationHash(ticket), clock.instant().plus(ticketTtl))
        return ticket
    }

    override fun learn(
        accommodationId: String,
        runId: String,
        command: NavigationLearnCommand,
    ): NavigationEdgeResult {
        val requestId = command.requestId
        val edge = NavigationEdge(command.source, command.target, action(command.action))
        require(edge.source != edge.target && requestId.matches(Regex("[a-zA-Z0-9-]{1,100}")))
        // The guard and judge decisions bind the edge to these screen ids; a signed
        // screen binds its route and skeleton to the id, so the stored node is the observed one.
        val screens = listOf(command.sourceScreen, command.targetScreen).map { NavigationScreen(it.id, it.route, it.skeleton) }
        require(screens.map { it.id } == listOf(edge.source, edge.target) && screens.all { it.signed })
        val run = active(accommodationId, runId)
        // The graph learns from exploration only; a recipe run replays the recipe's own edges.
        if (run.recipe != null) throw NavigationFailure("NAVIGATION_RECIPE_READ_ONLY", NavigationFailureKind.CONFLICT)
        return edgeResult(store.learn(run, requestId, edge, screens, command.guardId, command.judgeId))
    }

    override fun finish(
        accommodationId: String,
        runId: String,
        outcome: String,
        interruptions: List<NavigationInterruptionCommand>,
    ) {
        require(outcome in setOf("REACHED", "EXHAUSTED", "LIMIT", "CANCELLED", "UNAVAILABLE"))
        require(interruptions.size <= NavigationInterruption.MAX)
        store.finish(
            run(accommodationId, runId),
            outcome,
            interruptions.map { NavigationInterruption(it.kind, it.reason, it.source, it.action) },
        )
    }

    private fun action(input: NavigationActionCommand) = NavigationAction(input.kind, input.frameId, input.ref, input.locator)

    private fun evidence(input: NavigationEvidenceCommand) =
        NavigationEvidence(
            input.state,
            input.canonical,
            input.candidates.map {
                NavigationCandidate(
                    it.frameId,
                    it.ref,
                    it.role,
                    it.name,
                    it.ancestors.map { ancestor -> CandidateAncestor(ancestor.role, ancestor.name) },
                    it.text,
                    it.url,
                    it.selector,
                    it.attributes,
                    it.place,
                    it.enclosing,
                    it.holds,
                )
            },
            NavigationScreen(input.screen.id, input.screen.route, input.screen.skeleton),
        )

    private fun nodeResult(node: NavigationNode) =
        NavigationNodeResult(node.screen.id, node.screen.route, node.screen.skeleton, node.description)

    private fun edgeResult(edge: NavigationEdge) =
        NavigationEdgeResult(
            edge.source,
            edge.target,
            NavigationActionResult(edge.action.kind, edge.action.frameId, edge.action.ref, edge.action.locator),
        )
}
