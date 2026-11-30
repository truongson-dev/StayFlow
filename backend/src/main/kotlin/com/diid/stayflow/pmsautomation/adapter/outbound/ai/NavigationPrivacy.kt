package com.diid.stayflow.pmsautomation.adapter.outbound.ai

import com.diid.stayflow.pmsautomation.domain.model.NavigationCandidate
import com.diid.stayflow.pmsautomation.domain.model.NavigationEvidence
import com.fasterxml.jackson.core.JacksonException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import com.fasterxml.jackson.databind.node.TextNode
import java.net.URI
import java.net.URISyntaxException
import java.text.Normalizer
import java.util.Collections
import java.util.IdentityHashMap

/**
 * Model view privacy (`privacy-v2`), applied to every text this adapter sends a provider. Personal
 * and shop data are removed and everything else stays, so room numbers, room types, floors,
 * statuses, prices and UI words keep reaching the model. What is data is decided by its place on
 * the page:
 *
 * - person fields: grid cells under a guest/customer/staff column header, the value next to such a
 *   label, a text field labelled for a person, and a capitalized name next to a phone, email or ID;
 * - patterns: phones, identity and card numbers, passports and emails anywhere, and the name in
 *   "Nguyễn Văn An - 0912345678";
 * - prose: runs of two or more capitalized words in running text (an activity feed's actor);
 * - shop: URL path segments every path of one host on the page shares (the shop slug), or every
 *   letter segment when a host shows a single path.
 *
 * A person field is removed whole, and its value inside the texts of its record (a row's name).
 * Values of two or more words and shop segments are removed wherever they repeat. A one-word value
 * may be spelled like UI text (a guest named "Sạch"), so elsewhere it only goes where a text is
 * exactly that value and no text outside person fields on the page reads the same.
 * The Extension masks its context the same way (sync-pms/navigation/privacy.ts); change both
 * together and keep the shared vectors equal.
 */
object NavigationPrivacy {
    const val VERSION = "privacy-v2"

    /**
     * A person or shop value. [inside]: also removed inside longer texts (two or more words, shop
     * segments). [exact] false: UI text reads the same, so a text that is exactly this value stays.
     */
    data class Value(
        val value: String,
        val inside: Boolean,
        val exact: Boolean,
    )

    /** The person and shop values of the observed pages, longest first. */
    data class ModelPrivacy(
        val values: List<Value>,
    )

    // Labels of fields that hold a person or the shop account (Vietnamese PMS and English).
    private val dataLabels =
        setOf(
            "khách hàng",
            "tên khách",
            "tên khách hàng",
            "họ tên",
            "họ và tên",
            "người đặt",
            "người liên hệ",
            "liên hệ",
            "người tạo",
            "người nhận",
            "người thu",
            "người bán",
            "nhân viên",
            "thu ngân",
            "tên gian hàng",
            "guest",
            "guest name",
            "customer",
            "customer name",
            "contact",
            "contact name",
            "full name",
            "booker",
            "staff",
            "cashier",
        )
    private val cells = setOf("columnheader", "gridcell", "cell", "rowheader")
    private val fields = setOf("textbox", "combobox", "searchbox", "spinbutton")

    // Controls and options name UI; a label is never one (a menu entry "Khách hàng" labels nothing), nor a table cell.
    private val controls =
        fields +
            setOf(
                "button",
                "link",
                "tab",
                "menuitem",
                "menuitemcheckbox",
                "menuitemradio",
                "option",
                "checkbox",
                "radio",
                "switch",
                "treeitem",
                "listbox",
                "slider",
            )

    // String values under these keys are identifiers, enums, the owner's goal or model-written descriptions.
    private val kept =
        setOf(
            "role",
            "cursor",
            "kind",
            "action",
            "state",
            "screen",
            "source",
            "target",
            "id",
            "ref",
            "version",
            "outcome",
            "requestId",
            "goal",
            "of",
            "description",
            "targetDescription",
            "recoveryTarget",
        )
    private const val EMAIL = """[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}"""

    // Vietnamese phones: +84/84/0 and nine digits; identity and card numbers: nine or more digits.
    private const val PHONE = """(?<![\p{L}\p{N}_+-])(?:\+84|84|0)(?:[ .-]?\d){9}(?![\p{L}\p{N}_-])"""
    private const val NUMBER = """(?<![\p{L}\p{N}_-])\d(?:[ -]?\d){8,18}(?![\p{L}\p{N}_-])"""
    private const val PASSPORT = """(?<![\p{L}\p{N}_-])[A-Z]\d{7}(?![\p{L}\p{N}_-])"""
    private const val PII_SOURCE = "$EMAIL|$PHONE|$NUMBER|$PASSPORT"
    private const val EDGE_BEFORE = """(?<![\p{L}\p{M}\p{N}])"""
    private const val EDGE_AFTER = """(?![\p{L}\p{M}\p{N}])"""
    private const val CAPITAL = """\p{Lu}[\p{L}\p{M}]*"""
    private const val PROPER_SOURCE = """$CAPITAL(?:[ \t]+$CAPITAL)+"""
    private const val MASK = "•"
    private val pii = Regex(PII_SOURCE)
    private val onlyPii = Regex("^(?:$PII_SOURCE)$")

    // A capitalized name a separator joins to a phone, email or ID, or two or more such words before one.
    private val contact =
        Regex(
            """$EDGE_BEFORE(?:$CAPITAL(?:[ \t]+$CAPITAL){0,5}(?=[ \t]*[-–|,(][ \t]*(?:$PII_SOURCE))""" +
                """|$CAPITAL(?:[ \t]+$CAPITAL){1,5}(?=[ \t]+(?:$PII_SOURCE)))""",
        )
    private val proper = Regex("$EDGE_BEFORE$PROPER_SOURCE$EDGE_AFTER")
    private val onlyProper = Regex("^$PROPER_SOURCE$")
    private val word = Regex("""[\p{L}\p{M}]+""")
    private val letter = Regex("""\p{L}""")
    private val notLabel = Regex("""[^\p{L}\p{M}\p{N}]+""")
    private val mapper = ObjectMapper()

    // Longest first, then by UTF-16 code units: the same order as the Extension, whatever the locale.
    private val longestFirst = compareByDescending<String> { it.length }.thenBy { it }

    private fun nfc(value: String) = Normalizer.normalize(value, Normalizer.Form.NFC)

    private fun string(value: JsonNode?) = if (value != null && value.isTextual) nfc(value.asText()).trim() else ""

    private fun roleOf(node: JsonNode) =
        node
            .path("role")
            .takeIf { it.isTextual }
            ?.asText()
            .orEmpty()

    private fun childrenOf(node: JsonNode): List<JsonNode> =
        node
            .path("children")
            .takeIf { it.isArray }
            ?.toList()
            .orEmpty()

    // A label's words only: icons (private-use glyphs), colons and required-field stars are not part of it.
    private fun label(value: String) = value.replace(notLabel, " ").trim().lowercase()

    private fun isDataLabel(value: String) = label(value) in dataLabels

    private fun namesData(value: JsonNode?): Boolean {
        val padded = " ${label(string(value))} "
        return dataLabels.any { padded.contains(" $it ") }
    }

    // What an item shows: a string, else a node's name, else its text.
    private fun shown(item: JsonNode?): String =
        when {
            item == null -> ""
            item.isTextual -> string(item)
            item.isObject -> string(item.get("name")).ifEmpty { string(item.get("text")) }
            else -> ""
        }

    private fun isValue(value: String) = value.length >= 2 && letter.containsMatchIn(value)

    private fun isProse(value: String) = word.findAll(value).count() >= 4

    private fun isLabel(item: JsonNode) =
        item.isTextual ||
            (
                item.isObject &&
                    childrenOf(item).isEmpty() &&
                    roleOf(item) !in controls &&
                    roleOf(item) !in cells &&
                    string(item.get("cursor")) != "pointer"
            )

    // The texts of a node that show data; a field's name is its label, only its value is data.
    private fun dataKeys(node: JsonNode) = if (roleOf(node) in fields) listOf("text") else listOf("name", "text")

    private fun alternation(values: Collection<String>) =
        Regex("$EDGE_BEFORE(?:${values.sortedWith(longestFirst).joinToString("|") { Regex.escape(it) }})$EDGE_AFTER")

    private class Classified(
        val marked: MutableSet<JsonNode>,
        val scoped: IdentityHashMap<JsonNode, Set<String>>,
        val values: Set<String>,
        val texts: Set<String>,
        val tenant: Set<String>,
    )

    /**
     * Finds the person fields of one tree. Returns the marked nodes, for every node the values of
     * marked nodes below it (its record), all values found, the texts outside person fields, and
     * the shop segments of its URLs.
     */
    private fun classify(root: JsonNode): Classified {
        val marked: MutableSet<JsonNode> = Collections.newSetFromMap(IdentityHashMap())
        val values = linkedSetOf<String>()
        val scoped = IdentityHashMap<JsonNode, Set<String>>()
        val texts = mutableSetOf<String>()
        val frames =
            root
                .path("frames")
                .takeIf { root.isObject && it.isArray }
                ?.toList()
                .orEmpty()

        fun mark(item: JsonNode?) {
            if (item == null || !item.isObject || roleOf(item) == "button") return
            marked.add(item)
            childrenOf(item).forEach(::mark)
        }

        fun scan(value: String) = contact.findAll(nfc(value)).forEach { values.add(it.value) }

        // A header row names the columns of the rows after it in the same frame (grids may split
        // header and body into separate tables).
        var columns = emptyList<Int>()

        fun visit(items: List<JsonNode>) {
            val present = items.filter { shown(it).isNotEmpty() || (it.isObject && childrenOf(it).isNotEmpty()) }
            present.forEachIndexed { index, item ->
                // The value next to a person label, and a capitalized name next to a phone, email or ID
                // (a label beside a phone, "Thông tin", is not capitalized as a name).
                val next = present.getOrNull(index + 1)
                if (next != null && isLabel(item) && isDataLabel(shown(item))) {
                    if (next.isTextual && isValue(string(next))) values.add(string(next))
                    mark(next)
                }
                if (index > 0 && onlyPii.matches(shown(item)) && onlyProper.matches(shown(present[index - 1]))) {
                    mark(present[index - 1])
                }
            }
            for (item in items) {
                if (item.isTextual) {
                    scan(item.asText())
                    if (isProse(item.asText())) {
                        proper.findAll(nfc(item.asText()).replace(pii, "#")).forEach { values.add(it.value) }
                    }
                    continue
                }
                if (!item.isObject) continue
                val role = roleOf(item)
                val rowCells = childrenOf(item).filter { it.isObject && roleOf(it) in cells }
                if (role == "row" && rowCells.any { roleOf(it) == "columnheader" }) {
                    columns = rowCells.indices.filter { isDataLabel(shown(rowCells[it])) }
                } else if (role == "row") {
                    columns.forEach { mark(rowCells.getOrNull(it)) }
                }
                if (role in fields && (namesData(item.get("name")) || namesData(item.get("placeholder")))) mark(item)
                for (key in listOf("name", "text")) item.get(key)?.takeIf { it.isTextual }?.let { scan(it.asText()) }
                visit(childrenOf(item))
            }
        }

        // Values of marked nodes in a subtree; records them per node and collects unmarked texts.
        fun collect(item: JsonNode): Set<String> {
            val found = linkedSetOf<String>()
            if (item.isTextual) {
                string(item).takeIf { it.isNotEmpty() }?.let(texts::add)
                return found
            }
            if (!item.isObject) return found
            childrenOf(item).forEach { found.addAll(collect(it)) }
            if (found.isNotEmpty()) scoped[item] = found.toSet()
            if (item in marked) {
                dataKeys(item).map { string(item.get(it)) }.filter(::isValue).forEach(found::add)
            } else {
                listOf("name", "text").map { string(item.get(it)) }.filter { it.isNotEmpty() }.forEach(texts::add)
            }
            values.addAll(found)
            return found
        }
        for (frame in frames) {
            val tree =
                frame
                    .path("tree")
                    .takeIf { it.isArray }
                    ?.toList()
                    .orEmpty()
            columns = emptyList()
            visit(tree)
            tree.forEach { collect(it) }
        }
        return Classified(marked, scoped, values, texts, tenant(frames))
    }

    // URL path segments that name the shop: shared by every path one host shows on the page.
    private fun tenant(frames: List<JsonNode>): Set<String> {
        val paths = linkedMapOf<String, MutableList<List<String>>>()

        fun add(
            value: JsonNode?,
            base: String,
        ) {
            if (value == null || !value.isTextual || value.asText().isEmpty()) return
            val url =
                try {
                    if (base.isEmpty()) URI(value.asText()) else URI(base).resolve(value.asText())
                } catch (_: URISyntaxException) {
                    return
                } catch (_: IllegalArgumentException) {
                    return
                }
            val scheme = url.scheme?.lowercase()
            if ((scheme != "http" && scheme != "https") || url.host == null) return
            val host = url.host.lowercase() + if (url.port == -1) "" else ":${url.port}"
            paths
                .getOrPut(host) { mutableListOf() }
                .add(
                    url.rawPath
                        .orEmpty()
                        .split("/")
                        .filter { letter.containsMatchIn(it) },
                )
        }

        fun visit(
            items: List<JsonNode>,
            base: String,
        ) {
            for (item in items.filter { it.isObject }) {
                add(item.get("url"), base)
                visit(childrenOf(item), base)
            }
        }
        for (frame in frames) {
            val base =
                frame
                    .path("url")
                    .takeIf { it.isTextual }
                    ?.asText()
                    .orEmpty()
            add(frame.get("url"), base)
            visit(
                frame
                    .path("tree")
                    .takeIf { it.isArray }
                    ?.toList()
                    .orEmpty(),
                base,
            )
        }
        return paths.values
            .flatMap { lists -> lists.first().filter { segment -> lists.all { segment in it } } }
            .toSet()
    }

    /** The person and shop values of the observed pages (source and target of one question). */
    fun privacy(vararg evidence: NavigationEvidence?): ModelPrivacy {
        val values = linkedSetOf<String>()
        val texts = mutableSetOf<String>()
        val shop = linkedSetOf<String>()
        for (item in evidence.filterNotNull()) {
            val found = classify(mapper.readTree(item.canonical))
            values.addAll(found.values)
            texts.addAll(found.texts)
            found.tenant.forEach { shop.add(nfc(it)) }
        }
        val all = linkedMapOf<String, Value>()
        for (value in values) {
            val inside = word.findAll(value).count() >= 2
            all[value] = Value(value, inside, inside || value !in texts)
        }
        shop.forEach { all[it] = Value(it, inside = true, exact = true) }
        return ModelPrivacy(all.values.sortedWith(compareBy(longestFirst) { it.value }))
    }

    /** Masks one text: person and shop values, contact names and patterns; [prose] also proper-noun runs. */
    fun text(
        value: String,
        privacy: ModelPrivacy,
        prose: Boolean = false,
    ): String {
        var text = nfc(value)
        if (privacy.values.isNotEmpty()) {
            val entries = privacy.values.associateBy { it.value }
            val whole = text.trim()
            text =
                alternation(entries.keys).replace(text) { match ->
                    val entry = entries[match.value]
                    if ((if (match.value == whole) entry?.exact else entry?.inside) == true) MASK else match.value
                }
        }
        text = text.replace(contact, MASK).replace(pii, "#")
        return if (prose && isProse(text)) text.replace(proper, MASK) else text
    }

    private class Scope(
        val privacy: ModelPrivacy,
        val marked: Set<JsonNode>,
        val scoped: IdentityHashMap<JsonNode, Set<String>>,
    )

    private fun maskString(
        value: String,
        scope: Scope,
        record: Set<String>?,
        prose: Boolean,
    ): String {
        val own = if (record.isNullOrEmpty()) value else alternation(record).replace(nfc(value), MASK)
        return text(own, scope.privacy, prose)
    }

    // A control's own name or text when it is a person value (a guest link): its ancestors are its record.
    private fun ownValues(
        name: String,
        text: String,
        privacy: ModelPrivacy,
    ): Set<String> {
        val exact =
            privacy.values
                .filter { it.exact }
                .map { it.value }
                .toSet()
        return listOf(name, text).filter { it in exact }.toSet()
    }

    private fun maskNode(
        node: JsonNode,
        scope: Scope,
    ): ObjectNode {
        val person = node in scope.marked
        val data = dataKeys(node)
        val record = scope.scoped[node]
        val result = mapper.createObjectNode()
        node.fields().forEach { (key, item) ->
            val masked =
                when {
                    // A control described for a model (a choice, the action element) carries its ancestors' names.
                    key == "ancestors" && item.isArray -> {
                        val own = ownValues(string(node.get("name")), string(node.get("text")), scope.privacy)
                        mapper.createArrayNode().also { array ->
                            item.forEach { ancestor ->
                                array.add(
                                    if (ancestor.isObject) {
                                        mapper.createObjectNode().also { masked ->
                                            ancestor.fields().forEach { (name, value) ->
                                                masked.set<JsonNode>(
                                                    name,
                                                    if (value.isTextual && name !in kept) {
                                                        TextNode(maskString(value.asText(), scope, own, false))
                                                    } else {
                                                        mask(value, scope, name)
                                                    },
                                                )
                                            }
                                        }
                                    } else {
                                        mask(ancestor, scope, key)
                                    },
                                )
                            }
                        }
                    }

                    person && key in data && item.isTextual -> {
                        TextNode(if (isValue(string(item))) MASK else text(item.asText(), scope.privacy))
                    }

                    (key == "children" || key == "tree") && item.isArray -> {
                        mapper.createArrayNode().also { array ->
                            item.forEach { child ->
                                array.add(
                                    if (child.isTextual) {
                                        TextNode(maskString(child.asText(), scope, record, true))
                                    } else {
                                        mask(child, scope, key)
                                    },
                                )
                            }
                        }
                    }

                    // A row built from a bare string (no role) carries running text.
                    item.isTextual && key !in kept -> {
                        TextNode(maskString(item.asText(), scope, record, key == "text" && !node.has("role")))
                    }

                    else -> {
                        mask(item, scope, key)
                    }
                }
            result.set<JsonNode>(key, masked)
        }
        return result
    }

    private fun mask(
        value: JsonNode,
        scope: Scope,
        key: String,
    ): JsonNode =
        when {
            value.isTextual -> {
                if (key in kept) value else TextNode(text(value.asText(), scope.privacy))
            }

            value.isArray -> {
                mapper.createArrayNode().also { array -> value.forEach { array.add(mask(it, scope, key)) } }
            }

            value.isObject -> {
                maskNode(value, scope)
            }

            else -> {
                value
            }
        }

    /**
     * Masks every string in a JSON value except identifiers and descriptions (see [kept]). A page
     * tree (`frames`) is classified itself, so its person fields and their records go whole.
     */
    fun json(
        value: JsonNode,
        privacy: ModelPrivacy,
    ): JsonNode {
        val found = classify(value)
        return mask(value, Scope(privacy, found.marked, found.scoped), "")
    }

    /** A model input the client built as JSON; any other text is masked as text. */
    fun input(
        value: String,
        privacy: ModelPrivacy,
    ): String =
        try {
            mapper.writeValueAsString(json(mapper.readTree(value), privacy))
        } catch (_: JacksonException) {
            text(value, privacy)
        }

    /** What a model needs of a control: its meaning, never its targeting data. */
    fun element(
        candidate: NavigationCandidate,
        privacy: ModelPrivacy,
    ): JsonNode =
        json(
            mapper.valueToTree(
                mapOf(
                    "role" to candidate.role,
                    "name" to candidate.name,
                    "text" to candidate.text,
                    "url" to candidate.url,
                    "ancestors" to candidate.ancestors.map { mapOf("role" to it.role, "name" to it.name) },
                ),
            ),
            privacy,
        )
}
