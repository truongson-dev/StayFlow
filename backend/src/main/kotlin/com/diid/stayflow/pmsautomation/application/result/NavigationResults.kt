package com.diid.stayflow.pmsautomation.application.result

data class NavigationLimitsResult(
    val maxSteps: Int,
    val maxModelCalls: Int,
    val maxDurationMs: Long,
    val maxObservations: Int,
    val maxContextChars: Int,
    val recordSteps: Int,
    val maxRunSteps: Int,
)

data class NavigationRunResult(
    val id: String,
    val goal: String,
    val expect: List<String>,
    val limits: NavigationLimitsResult,
    /** The recipe version the run reads by: the server answers its decisions from that recipe, without a model. */
    val recipe: Int? = null,
)

data class NavigationNodeResult(
    val screen: String,
    val route: String,
    val skeleton: List<String>,
    val description: String,
)

/** A described screen; [charged] is false when the description already existed and no model was called. */
data class NavigationDescriptionResult(
    val node: NavigationNodeResult,
    val charged: Boolean,
)

data class NavigationActionResult(
    val kind: String,
    val frameId: Int,
    val ref: String,
    val locator: String? = null,
)

data class NavigationEdgeResult(
    val source: String,
    val target: String,
    val action: NavigationActionResult,
)

data class NavigationGraphResult(
    val nodes: List<NavigationNodeResult>,
    val edges: List<NavigationEdgeResult>,
)

data class NavigationDecisionResult(
    val id: String,
    val requestId: String,
    val source: String,
    val kind: String,
    val answer: String,
    val probability: Double,
    /** GUARD YES only: the short-lived ticket that lets the client execute and Judge this action once. */
    val ticket: String? = null,
    /** False when the server answered without a model (a refused Guard, a Judge of an unchanged page): no model call was spent. */
    val charged: Boolean = true,
)

data class RecipeActionResult(
    val kind: String,
    val locator: String,
)

data class RecipeSectionResult(
    val name: String,
    val goal: String,
    val expect: List<String>,
    val entry: String,
    /** Where the entry screen was observed: the Extension opens it to start the section. */
    val entryUrl: String,
    val screen: String,
    val read: String,
    val actions: List<RecipeActionResult>,
)

/** A reading recipe; [hash] is what a person confirms. */
data class NavigationRecipeResult(
    val version: Int,
    val status: String,
    val hash: String,
    val sections: List<RecipeSectionResult>,
    val screens: List<NavigationNodeResult>,
    val routes: List<NavigationEdgeResult>,
)
