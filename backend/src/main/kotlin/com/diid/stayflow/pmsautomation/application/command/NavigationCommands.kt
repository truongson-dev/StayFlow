package com.diid.stayflow.pmsautomation.application.command

data class NavigationActionCommand(
    val kind: String,
    val frameId: Int,
    val ref: String,
    val locator: String? = null,
)

data class NavigationAncestorCommand(
    val role: String,
    val name: String,
)

data class NavigationCandidateCommand(
    val frameId: Int,
    val ref: String,
    val role: String,
    val name: String,
    val ancestors: List<NavigationAncestorCommand>,
    val text: String = "",
    val url: String = "",
    val selector: List<String>? = null,
    val attributes: Map<String, String> = emptyMap(),
    val place: String = "",
    val enclosing: Set<String> = emptySet(),
    val holds: Set<String> = emptySet(),
)

data class NavigationScreenCommand(
    val id: String,
    val route: String,
    val skeleton: List<String>,
)

data class NavigationEvidenceCommand(
    val state: String,
    val canonical: String,
    val candidates: List<NavigationCandidateCommand>,
    val screen: NavigationScreenCommand,
)

data class NavigationChoiceCommand(
    val id: String,
    val description: String,
)

data class NavigationDecisionCommand(
    val requestId: String,
    val kind: String,
    val source: NavigationEvidenceCommand,
    val target: NavigationEvidenceCommand?,
    val action: NavigationActionCommand?,
    val choices: List<NavigationChoiceCommand>,
    val context: String,
    val ticket: String? = null,
    /** The client's descriptor of the action's target (`target-v2`), checked against the source page. */
    val actionTarget: NavigationTargetCommand? = null,
    /** FIELD only: the `RecipeField` the question looks for. */
    val field: String? = null,
)

data class NavigationTargetCommand(
    val role: String,
    val strategies: List<List<String>>,
)

data class NavigationLearnCommand(
    val requestId: String,
    val source: String,
    val target: String,
    val action: NavigationActionCommand,
    val guardId: String,
    val judgeId: String,
    val sourceScreen: NavigationScreenCommand,
    val targetScreen: NavigationScreenCommand,
)

data class RecipeActionCommand(
    val kind: String,
    val locator: String,
)

/** A section Jev learned: the screen its route starts from and the one it reads, and how it reads it. */
data class RecipeSectionCommand(
    val name: String,
    val goal: String,
    val expect: List<String>,
    val entry: String,
    val entryUrl: String,
    val screen: String,
    val read: String,
    val actions: List<RecipeActionCommand>,
)

data class NavigationInterruptionCommand(
    val kind: String,
    val reason: String,
    val source: String,
    val action: String,
)
