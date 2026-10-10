package com.diid.stayflow.pmsautomation.adapter.inbound.web.mapper

import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.DecideNavigationRequest
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.FinishNavigationRequest
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.LearnNavigationRequest
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.NavigationActionRequest
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.NavigationEvidenceRequest
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.NavigationScreenRequest
import com.diid.stayflow.pmsautomation.adapter.inbound.web.request.RecipeSectionRequest
import com.diid.stayflow.pmsautomation.adapter.inbound.web.response.NavigationActionResponse
import com.diid.stayflow.pmsautomation.adapter.inbound.web.response.NavigationDecisionResponse
import com.diid.stayflow.pmsautomation.adapter.inbound.web.response.NavigationDescriptionResponse
import com.diid.stayflow.pmsautomation.adapter.inbound.web.response.NavigationEdgeResponse
import com.diid.stayflow.pmsautomation.adapter.inbound.web.response.NavigationGraphResponse
import com.diid.stayflow.pmsautomation.adapter.inbound.web.response.NavigationLimitsResponse
import com.diid.stayflow.pmsautomation.adapter.inbound.web.response.NavigationNodeResponse
import com.diid.stayflow.pmsautomation.adapter.inbound.web.response.NavigationRecipeResponse
import com.diid.stayflow.pmsautomation.adapter.inbound.web.response.NavigationRunResponse
import com.diid.stayflow.pmsautomation.adapter.inbound.web.response.RecipeActionResponse
import com.diid.stayflow.pmsautomation.adapter.inbound.web.response.RecipeSectionResponse
import com.diid.stayflow.pmsautomation.application.command.NavigationActionCommand
import com.diid.stayflow.pmsautomation.application.command.NavigationAncestorCommand
import com.diid.stayflow.pmsautomation.application.command.NavigationCandidateCommand
import com.diid.stayflow.pmsautomation.application.command.NavigationChoiceCommand
import com.diid.stayflow.pmsautomation.application.command.NavigationDecisionCommand
import com.diid.stayflow.pmsautomation.application.command.NavigationEvidenceCommand
import com.diid.stayflow.pmsautomation.application.command.NavigationInterruptionCommand
import com.diid.stayflow.pmsautomation.application.command.NavigationLearnCommand
import com.diid.stayflow.pmsautomation.application.command.NavigationScreenCommand
import com.diid.stayflow.pmsautomation.application.command.NavigationTargetCommand
import com.diid.stayflow.pmsautomation.application.command.RecipeActionCommand
import com.diid.stayflow.pmsautomation.application.command.RecipeSectionCommand
import com.diid.stayflow.pmsautomation.application.result.NavigationDecisionResult
import com.diid.stayflow.pmsautomation.application.result.NavigationDescriptionResult
import com.diid.stayflow.pmsautomation.application.result.NavigationEdgeResult
import com.diid.stayflow.pmsautomation.application.result.NavigationGraphResult
import com.diid.stayflow.pmsautomation.application.result.NavigationNodeResult
import com.diid.stayflow.pmsautomation.application.result.NavigationRecipeResult
import com.diid.stayflow.pmsautomation.application.result.NavigationRunResult
import com.diid.stayflow.pmsautomation.domain.model.CandidateAncestor
import com.diid.stayflow.pmsautomation.domain.model.NavigationAction
import com.diid.stayflow.pmsautomation.domain.model.NavigationCandidate
import com.diid.stayflow.pmsautomation.domain.model.NavigationEvidence
import com.diid.stayflow.pmsautomation.domain.model.NavigationInterruption
import com.diid.stayflow.pmsautomation.domain.model.NavigationScreen
import com.diid.stayflow.pmsautomation.domain.model.NavigationTarget
import com.diid.stayflow.pmsautomation.domain.model.ScreenElement
import com.diid.stayflow.pmsautomation.domain.model.ScreenFrame
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.stereotype.Component

@Component
class NavigationWebMapper(
    private val mapper: ObjectMapper,
) {
    // Mirrors the page runtime's identity attributes (pms-navigation/selector-runtime.js).
    private val identityAttributes = setOf("id", "name", "data-testid", "data-test", "data-qa", "data-cy", "aria-label", "title")

    // Mirrors sync-pms navigation/tree.ts: roles a page can show without a name or text (an icon button or link).
    private val placedRoles = setOf("button", "link", "tab", "menuitem", "treeitem", "option")

    // Icon-font glyphs (private use characters) show an icon, not a name.
    private val glyphs = Regex("\\p{Co}")

    /**
     * A shown control without a name or text in the masked tree, whose names and texts are already trimmed: empty once
     * its icon glyphs are left out (KiotViet's pager buttons are named by a glyph only).
     */
    private fun placed(node: JsonNode) =
        node.isObject &&
            node.path("role").asText() in placedRoles &&
            listOf("name", "text").all {
                !node.path(it).isTextual ||
                    node
                        .path(it)
                        .textValue()
                        .replace(glyphs, "")
                        .isEmpty()
            } &&
            !(node.path("ariaHidden").isBoolean && node.path("ariaHidden").booleanValue())

    fun response(value: NavigationRunResult) =
        NavigationRunResponse(
            value.id,
            value.goal,
            value.expect,
            value.limits.let {
                NavigationLimitsResponse(
                    it.maxSteps,
                    it.maxModelCalls,
                    it.maxDurationMs,
                    it.maxObservations,
                    it.maxContextChars,
                    it.recordSteps,
                    it.maxRunSteps,
                )
            },
            value.recipe,
        )

    fun response(value: NavigationRecipeResult) =
        NavigationRecipeResponse(
            value.version,
            value.status,
            value.hash,
            value.sections.map { section ->
                RecipeSectionResponse(
                    section.name,
                    section.goal,
                    section.expect,
                    section.entry,
                    section.entryUrl,
                    section.screen,
                    section.read,
                    section.actions.map { RecipeActionResponse(it.kind, it.locator) },
                )
            },
            value.screens.map(::response),
            value.routes.map(::response),
        )

    fun sections(input: List<RecipeSectionRequest>) =
        input.map { section ->
            RecipeSectionCommand(
                section.name,
                section.goal,
                section.expect,
                section.entry,
                section.entryUrl,
                section.screen,
                section.read,
                section.actions.map { RecipeActionCommand(it.kind, it.locator) },
            )
        }

    fun response(value: NavigationNodeResult) = NavigationNodeResponse(value.screen, value.route, value.skeleton, value.description)

    fun response(value: NavigationDescriptionResult) =
        value.node.let { NavigationDescriptionResponse(it.screen, it.route, it.skeleton, it.description, value.charged) }

    fun response(value: NavigationEdgeResult) =
        NavigationEdgeResponse(
            value.source,
            value.target,
            value.action.let {
                NavigationActionResponse(it.kind, it.frameId, it.ref, it.locator)
            },
        )

    fun response(value: NavigationGraphResult) = NavigationGraphResponse(value.nodes.map(::response), value.edges.map(::response))

    fun response(value: NavigationDecisionResult) =
        NavigationDecisionResponse(
            value.id,
            value.requestId,
            value.source,
            value.kind,
            value.answer,
            value.probability,
            value.ticket,
            value.charged,
        )

    fun learn(input: LearnNavigationRequest) =
        NavigationLearnCommand(
            input.requestId,
            input.source,
            input.target,
            action(input.action),
            input.guardDecisionId,
            input.judgeDecisionId,
            screen(input.sourceScreen),
            screen(input.targetScreen),
        )

    fun interruptions(input: FinishNavigationRequest): List<NavigationInterruptionCommand> {
        require(input.interruptions.size <= NavigationInterruption.MAX)
        return input.interruptions.map { NavigationInterruptionCommand(it.kind, it.reason, it.source, it.action) }
    }

    private fun screen(input: NavigationScreenRequest) = NavigationScreenCommand(input.id, input.route, input.skeleton)

    fun action(input: NavigationActionRequest) = NavigationActionCommand(input.kind, input.frameId, input.ref, input.locator)

    fun evidence(input: NavigationEvidenceRequest): NavigationEvidenceCommand {
        require(input.canonical.length <= 200_000 && input.candidates.size <= 2000)
        require(input.snapshot != null && input.snapshot.length <= 200_000)
        val root = mapper.readTree(input.snapshot)
        // v3: frames carry their document URL and generated CSS paths are candidate data
        // outside the tree. Older observations named screens per exact state only.
        require(root.path("version").asText() == "aria-semantic-v3")

        fun semantic(node: JsonNode): JsonNode =
            when {
                node.isArray -> {
                    mapper.createArrayNode().also { array -> node.forEach { array.add(semantic(it)) } }
                }

                node.isObject -> {
                    mapper.createObjectNode().also { result ->
                        node.fields().forEach { (key, value) ->
                            if (key != "ref" && key != "frameId") result.set<JsonNode>(key, semantic(value))
                        }
                    }
                }

                else -> {
                    node
                }
            }
        require(semantic(root) == mapper.readTree(input.canonical))
        val frames = root.path("frames")
        require(frames.isArray && frames.size() in 1..50)
        val observed = mutableMapOf<String, NavigationCandidate>()
        val frameIds = mutableSetOf<Int>()

        // The roles of every element in [nodes], at any depth.
        fun roles(nodes: List<ScreenElement>): Set<String> = nodes.flatMapTo(mutableSetOf()) { roles(it.children) + it.role }

        // What an element holds. A row's selection box (a checkbox alone in its first cell, which picks the row in its
        // list) is set aside: it is how the list selects records, not a control of the record.
        fun held(
            role: String,
            children: List<ScreenElement>,
        ): Set<String> {
            val first = children.firstOrNull() ?: return emptySet()
            val box = first.children.singleOrNull()
            val selection =
                role == "row" && first.role in setOf("gridcell", "cell") && box?.role == "checkbox" && box.children.isEmpty()
            return if (selection) roles(children.drop(1)) + first.role else roles(children)
        }

        // Mirrors the Extension runtime: the nearest four ancestors, led by the enclosing dialog when it lies deeper.
        // [enclosing]: the roles of every ancestor, which the server alone reads (NavigationSafety.recordRow).
        fun visit(
            nodes: JsonNode,
            frame: Int,
            ancestors: List<CandidateAncestor>,
            dialog: CandidateAncestor?,
            enclosing: Set<String>,
            depth: Int,
        ): List<ScreenElement> {
            require(depth <= 100 && nodes.isArray)
            // An icon control's place among its siblings of that kind, disabled ones counted.
            val siblings = nodes.filter(::placed)
            return nodes.filter { it.isObject }.map { node ->
                val role = node.path("role").asText()
                val name = node.path("name").asText("")
                val ref = node.path("ref").asText("")
                val children =
                    if (node.has("children")) {
                        val ancestor = CandidateAncestor(role, name)
                        val inside = if (role == "dialog" || role == "alertdialog") ancestor else dialog
                        visit(node.get("children"), frame, (ancestors + ancestor).takeLast(4), inside, enclosing + role, depth + 1)
                    } else {
                        emptyList()
                    }
                if (ref.isNotBlank()) {
                    NavigationAction(frameId = frame, ref = ref)
                    val context = if (dialog != null && ancestors.none { it === dialog }) listOf(dialog) + ancestors else ancestors
                    val same = if (placed(node)) siblings.filter { it.path("role").asText() == role } else emptyList()
                    val place = if (same.isEmpty()) "" else "${same.indexOfFirst { it === node } + 1}/${same.size}"
                    val candidate =
                        NavigationCandidate(
                            frame,
                            ref,
                            role,
                            name,
                            context,
                            node.path("text").asText(""),
                            node.path("url").asText(""),
                            place = place,
                            enclosing = enclosing,
                            holds = held(role, children),
                        )
                    require(observed.put("$frame:$ref", candidate) == null)
                }
                ScreenElement(
                    role,
                    node
                        .get("name")
                        ?.takeIf { it.isTextual }
                        ?.asText()
                        .orEmpty(),
                    node.get("level")?.takeIf { it.isIntegralNumber && it.canConvertToInt() }?.asInt(),
                    node.path("selected").isBoolean && node.path("selected").booleanValue(),
                    node.has("unavailable"),
                    children,
                    node.path("hovered").isBoolean && node.path("hovered").booleanValue(),
                )
            }
        }
        val screenFrames =
            frames.map { frame ->
                val id = frame.path("frameId")
                require(id.isInt && frameIds.add(id.asInt()) && frame.path("url").isTextual)
                ScreenFrame(id.asInt(), frame.path("url").asText(), visit(frame.path("tree"), id.asInt(), emptyList(), null, emptySet(), 0))
            }
        val screen = NavigationScreen.of(screenFrames)
        require(input.screen.id == screen.id && input.screen.route == screen.route && input.screen.skeleton == screen.skeleton)
        val candidates =
            input.candidates.map { candidate ->
                val actual = observed["${candidate.frameId}:${candidate.ref}"] ?: throw IllegalArgumentException("Unknown observed ref")
                require(actual.role == candidate.role && actual.name == candidate.name && actual.text == candidate.text)
                require(actual.url == candidate.url && actual.ancestors == candidate.ancestors.map { CandidateAncestor(it.role, it.name) })
                require(actual.place == candidate.place)
                // Targeting data is not page state: format-checked here, proven only by later resolution.
                val selector =
                    candidate.selector?.also { path ->
                        require(path.size in 1..8)
                        require(path.all { it.length in 1..2000 && !Regex(":(?:nth-|first-|last-|only-)").containsMatchIn(it) })
                    }
                require(candidate.attributes.size <= identityAttributes.size && identityAttributes.containsAll(candidate.attributes.keys))
                require(candidate.attributes.values.all { it.length in 1..1000 })
                actual.copy(selector = selector, attributes = candidate.attributes)
            }
        NavigationEvidence(input.state, input.canonical, candidates, screen)
        return NavigationEvidenceCommand(
            input.state,
            input.canonical,
            candidates.map {
                NavigationCandidateCommand(
                    it.frameId,
                    it.ref,
                    it.role,
                    it.name,
                    it.ancestors.map { ancestor ->
                        NavigationAncestorCommand(ancestor.role, ancestor.name)
                    },
                    it.text,
                    it.url,
                    it.selector,
                    it.attributes,
                    it.place,
                    it.enclosing,
                    it.holds,
                )
            },
            NavigationScreenCommand(screen.id, screen.route, screen.skeleton),
        )
    }

    fun question(input: DecideNavigationRequest): NavigationDecisionCommand {
        val source = evidence(input.source)
        // The descriptor's shape is checked here; whether it is this page's descriptor of the control is the run's rule.
        val target =
            input.action?.locator?.let { descriptor ->
                require(descriptor.length in 1..16000)
                val tree = mapper.readTree(descriptor)
                require(tree.isObject && tree.fieldNames().asSequence().toSet() == setOf("version", "role", "strategies"))
                require(tree.path("version").textValue() == NavigationTarget.VERSION && tree.path("role").isTextual)
                val strategies =
                    tree.path("strategies").let { list ->
                        require(list.isArray)
                        list.map { strategy ->
                            require(strategy.isArray && strategy.all { it.isTextual })
                            strategy.map { it.textValue() }
                        }
                    }
                NavigationTargetCommand(tree.path("role").textValue(), strategies)
            }
        return NavigationDecisionCommand(
            input.requestId,
            input.kind,
            source,
            input.target?.let(::evidence),
            input.action?.let(::action),
            input.choices.map { NavigationChoiceCommand(it.id, it.description) },
            input.context,
            input.ticket,
            target,
            input.field,
        )
    }
}
