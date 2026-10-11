package com.diid.stayflow.pmsautomation.domain.port.outbound

import com.diid.stayflow.pmsautomation.domain.model.NavigationAction
import com.diid.stayflow.pmsautomation.domain.model.NavigationActor
import com.diid.stayflow.pmsautomation.domain.model.NavigationAnswer
import com.diid.stayflow.pmsautomation.domain.model.NavigationClaim
import com.diid.stayflow.pmsautomation.domain.model.NavigationEdge
import com.diid.stayflow.pmsautomation.domain.model.NavigationGraph
import com.diid.stayflow.pmsautomation.domain.model.NavigationInterruption
import com.diid.stayflow.pmsautomation.domain.model.NavigationNode
import com.diid.stayflow.pmsautomation.domain.model.NavigationQuestion
import com.diid.stayflow.pmsautomation.domain.model.NavigationRecipe
import com.diid.stayflow.pmsautomation.domain.model.NavigationRun
import com.diid.stayflow.pmsautomation.domain.model.NavigationScope
import com.diid.stayflow.pmsautomation.domain.model.NavigationScreen
import com.diid.stayflow.pmsautomation.domain.model.RecipeBody
import com.diid.stayflow.pmsautomation.domain.model.StoredNavigationDecision
import java.time.Instant

interface NavigationRepository {
    fun create(
        scope: NavigationScope,
        goal: String,
        expect: List<String>,
        requestId: String,
        expiresAt: Instant,
        recipe: Int? = null,
    ): NavigationRun

    fun run(
        actor: NavigationActor,
        id: String,
    ): NavigationRun

    fun graph(scope: NavigationScope): NavigationGraph

    fun node(
        scope: NavigationScope,
        screen: String,
    ): NavigationNode?

    fun describe(
        run: NavigationRun,
        node: NavigationNode,
    ): NavigationNode

    /**
     * Records [question] once per request id. A [charged] claim spends one of the run's [limit] model calls; an
     * uncharged one (a Guard the server refuses without a model) still needs a call left but spends none.
     */
    fun claim(
        run: NavigationRun,
        question: NavigationQuestion,
        limit: Int,
        guardId: String? = null,
        charged: Boolean = true,
    ): NavigationClaim

    /** Stores the hash of a GUARD YES decision's current ticket, replacing any earlier one. */
    fun ticket(
        run: NavigationRun,
        decisionId: String,
        ticketHash: String,
        expiresAt: Instant,
    )

    /** The GUARD decision whose live ticket has this hash and approved this exact action on this exact page, if any. */
    fun approval(
        run: NavigationRun,
        ticketHash: String,
        source: String,
        action: NavigationAction,
        now: Instant,
    ): String?

    /**
     * Whether [run] found its goal on [screen] (a GOAL answered YES) and read a field there (a FIELD answered with one
     * of its options): the screen shows the list the run reads.
     */
    fun listRead(
        run: NavigationRun,
        screen: String,
    ): Boolean

    /** Deletes runs (with their decisions and transitions) created before [runsBefore], and graph screens no edge uses
     * that were last written before [nodesBefore]; returns the number of deleted rows. */
    fun purge(
        runsBefore: Instant,
        nodesBefore: Instant,
    ): Int

    fun answer(
        run: NavigationRun,
        decisionId: String,
        answer: NavigationAnswer,
    ): StoredNavigationDecision

    fun fail(
        run: NavigationRun,
        decisionId: String,
    )

    fun learn(
        run: NavigationRun,
        requestId: String,
        edge: NavigationEdge,
        screens: List<NavigationScreen>,
        guardId: String,
        judgeId: String,
    ): NavigationEdge

    /** Closes the run with [outcome]; a non-empty [interruptions] is kept with it (an empty one leaves what it holds). */
    fun finish(
        run: NavigationRun,
        outcome: String,
        interruptions: List<NavigationInterruption>,
    )

    /** The scope's draft and active recipes (at most one of each). */
    fun recipes(scope: NavigationScope): List<NavigationRecipe>

    fun recipe(
        scope: NavigationScope,
        version: Int,
    ): NavigationRecipe?

    /** Whether the hotel has an active recipe on any PMS origin. */
    fun confirmed(accommodationId: String): Boolean

    /** Stores [body] as the scope's draft, replacing an earlier draft; its version follows the scope's confirmed ones. */
    fun draft(
        scope: NavigationScope,
        body: RecipeBody,
    ): NavigationRecipe

    /**
     * Makes the draft [version] active when its content still has [hash], retiring the active recipe; the confirming
     * actor is recorded.
     */
    fun confirm(
        scope: NavigationScope,
        version: Int,
        hash: String,
    ): NavigationRecipe
}
