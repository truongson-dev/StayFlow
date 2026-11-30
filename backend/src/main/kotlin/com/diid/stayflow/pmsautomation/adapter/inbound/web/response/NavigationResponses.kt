package com.diid.stayflow.pmsautomation.adapter.inbound.web.response

data class NavigationLimitsResponse(
    val maxSteps: Int,
    val maxModelCalls: Int,
    val maxDurationMs: Long,
    val maxObservations: Int,
    val maxContextChars: Int,
    val recordSteps: Int,
    val maxRunSteps: Int,
)

data class NavigationRunResponse(
    val id: String,
    val goal: String,
    val expect: List<String>,
    val limits: NavigationLimitsResponse,
    val recipe: Int? = null,
)

data class NavigationNodeResponse(
    val screen: String,
    val route: String,
    val skeleton: List<String>,
    val description: String,
)

/** A described screen; `charged` is false when the server already had its description and called no model. */
data class NavigationDescriptionResponse(
    val screen: String,
    val route: String,
    val skeleton: List<String>,
    val description: String,
    val charged: Boolean,
)

data class NavigationActionResponse(
    val kind: String,
    val frameId: Int,
    val ref: String,
    val locator: String? = null,
)

data class NavigationEdgeResponse(
    val source: String,
    val target: String,
    val action: NavigationActionResponse,
)

data class NavigationGraphResponse(
    val nodes: List<NavigationNodeResponse>,
    val edges: List<NavigationEdgeResponse>,
)

data class NavigationDecisionResponse(
    val id: String,
    val requestId: String,
    val source: String,
    val kind: String,
    val answer: String,
    val probability: Double,
    val ticket: String? = null,
    val charged: Boolean = true,
)

data class RecipeActionResponse(
    val kind: String,
    val locator: String,
)

data class RecipeSectionResponse(
    val name: String,
    val goal: String,
    val expect: List<String>,
    val entry: String,
    val entryUrl: String,
    val screen: String,
    val read: String,
    val actions: List<RecipeActionResponse>,
)

data class NavigationRecipeResponse(
    val version: Int,
    val status: String,
    val hash: String,
    val sections: List<RecipeSectionResponse>,
    val screens: List<NavigationNodeResponse>,
    val routes: List<NavigationEdgeResponse>,
)
