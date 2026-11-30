package com.diid.stayflow.pmsautomation.adapter.inbound.web.request

data class StartNavigationRequest(
    val origin: String,
    val goal: String,
    /** What the goal screen shows (records, columns, labels); none for a free-text goal. */
    val expect: List<String> = emptyList(),
    val requestId: String,
    /** The active recipe version to read by (a section's goal and facts); none for a run that learns. */
    val recipe: Int? = null,
)

data class NavigationAncestorRequest(
    val role: String,
    val name: String,
)

data class NavigationCandidateRequest(
    val frameId: Int,
    val ref: String,
    val role: String,
    val name: String,
    val ancestors: List<NavigationAncestorRequest> = emptyList(),
    val text: String = "",
    val url: String = "",
    val selector: List<String>? = null,
    val attributes: Map<String, String> = emptyMap(),
    /** An icon control's place among its unnamed siblings ("3/4"), as the snapshot shows it. */
    val place: String = "",
)

data class NavigationScreenRequest(
    val id: String,
    val route: String,
    val skeleton: List<String>,
)

data class NavigationEvidenceRequest(
    val state: String,
    val canonical: String,
    val candidates: List<NavigationCandidateRequest>,
    val screen: NavigationScreenRequest,
    val snapshot: String? = null,
)

data class NavigationActionRequest(
    val kind: String,
    val frameId: Int,
    val ref: String,
    val locator: String? = null,
)

data class DescribeNavigationRequest(
    val evidence: NavigationEvidenceRequest,
    val previous: String? = null,
)

data class NavigationChoiceRequest(
    val id: String,
    val description: String,
)

data class DecideNavigationRequest(
    val requestId: String,
    val kind: String,
    val source: NavigationEvidenceRequest,
    val target: NavigationEvidenceRequest? = null,
    val action: NavigationActionRequest? = null,
    val choices: List<NavigationChoiceRequest> = emptyList(),
    val context: String,
    // JUDGE only: the ticket its Guard approval returned.
    val ticket: String? = null,
    // FIELD only: the field (RecipeField) the question looks for.
    val field: String? = null,
)

data class LearnNavigationRequest(
    val requestId: String,
    val source: String,
    val target: String,
    val action: NavigationActionRequest,
    val guardDecisionId: String,
    val judgeDecisionId: String,
    // The edge's end screens: stored as graph nodes only when the edge is learned.
    val sourceScreen: NavigationScreenRequest,
    val targetScreen: NavigationScreenRequest,
)

data class NavigationInterruptionRequest(
    val kind: String,
    val reason: String,
    val source: String,
    val action: String,
)

data class FinishNavigationRequest(
    val outcome: String,
    // Absent from a client that predates them: nothing is recorded.
    val interruptions: List<NavigationInterruptionRequest> = emptyList(),
)

data class RecipeActionRequest(
    val kind: String,
    val locator: String,
)

data class RecipeSectionRequest(
    val name: String,
    val goal: String,
    val expect: List<String>,
    val entry: String,
    val entryUrl: String,
    val screen: String,
    val read: String,
    val actions: List<RecipeActionRequest> = emptyList(),
)

data class DraftRecipeRequest(
    val origin: String,
    val sections: List<RecipeSectionRequest>,
)

data class ConfirmRecipeRequest(
    val origin: String,
    val hash: String,
)
