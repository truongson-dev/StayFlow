package com.diid.stayflow.pmsautomation.domain.model

import java.text.Normalizer

/** One observed element as the screen signature reads it; text nodes carry no structure. */
data class ScreenElement(
    val role: String,
    val name: String = "",
    val level: Int? = null,
    val selected: Boolean = false,
    val unavailable: Boolean = false,
    val children: List<ScreenElement> = emptyList(),
    val hovered: Boolean = false,
)

data class ScreenFrame(
    val frameId: Int,
    val url: String,
    val tree: List<ScreenElement>,
)

/**
 * Coarse screen identity shared by every run of one accommodation and PMS origin:
 * the route plus the structural skeleton a person would use to name the page. The
 * exact page hash (evidence state) still guards each approved action. The Extension
 * computes the same signature (sync-pms/navigation/screen.ts); change both and
 * [VERSION] together.
 */
data class NavigationScreen(
    val id: String,
    val route: String,
    val skeleton: List<String>,
) {
    init {
        require(id.matches(Regex("[0-9a-f]{64}")) && route.length <= 2000)
        require(skeleton.size <= 1000 && skeleton.all { it.length <= 1000 })
    }

    /** True when [id] is this route and skeleton under the current [VERSION]; a stored node must be. */
    val signed get() = id == identity(route, skeleton)

    companion object {
        const val VERSION = "screen-v2"
        private const val NAME_LIMIT = 120
        private const val REPEATED_HEADINGS = 3
        private val landmarks = setOf("navigation", "main", "complementary", "form", "region", "search")

        // Headings inside these roles label records (rows, list items, options), not the screen.
        private val records = setOf("row", "cell", "gridcell", "listitem", "option")

        // What a table cell holds is a record's (its tabs and tables, once the record is opened in its table), not the screen's.
        private val cells = setOf("cell", "gridcell")

        // Live and promotional regions come and go on the same screen, in a dialog too.
        private val transient = setOf("alert", "status", "banner", "timer", "log", "marquee")

        /** Roles a person operates. A dialog holding none of these is a notice (a browser-permission hint, a toast), not a screen. */
        val controls =
            setOf(
                "button",
                "link",
                "textbox",
                "searchbox",
                "combobox",
                "listbox",
                "checkbox",
                "radio",
                "switch",
                "slider",
                "spinbutton",
                "tab",
                "menuitem",
                "menuitemcheckbox",
                "menuitemradio",
                "option",
                "treeitem",
            )
        private val hidden = Regex("[\\p{Cc}\\p{Cf}\\p{Co}\\p{Cs}]")
        private val separator = Regex("\\p{Z}+")
        private val digit = Regex("\\p{N}")
        private val letter = Regex("\\p{L}")
        private val escape = Regex("%[0-9A-Fa-f]{2}")

        private fun identity(
            route: String,
            skeleton: List<String>,
        ) = navigationHash((listOf(VERSION, route) + skeleton).joinToString("\u0000"))

        /** Words with a letter and no digit: counters, times, dates, money and record codes never name a screen. */
        fun text(value: String): String {
            val words =
                Normalizer
                    .normalize(value, Normalizer.Form.NFC)
                    .lowercase()
                    .replace(hidden, " ")
                    .split(separator)
                    .filter { it.isNotEmpty() && !digit.containsMatchIn(it) && letter.containsMatchIn(it) }
                    .joinToString(" ")
            // Code points, not UTF-16 units: a cut never leaves half a surrogate pair.
            return words
                .codePoints()
                .limit(NAME_LIMIT.toLong())
                .toArray()
                .let { String(it, 0, it.size) }
        }

        private fun segments(path: String) =
            path.split("/").joinToString("/") { segment ->
                if (digit.containsMatchIn(segment.replace(escape, "")) || segment.length > 40) ":id" else segment
            }

        /** Path and hash route; query strings and record identifiers are dropped. */
        fun route(url: String): String {
            val scheme = url.indexOf("://")
            if (scheme < 0) return ""
            val afterHost = url.substring(scheme + 3)
            val authority = afterHost.indexOfFirst { it == '/' || it == '?' || it == '#' }
            val rest = if (authority < 0) "" else afterHost.substring(authority)
            val hashAt = rest.indexOf('#')
            val path = (if (hashAt < 0) rest else rest.substring(0, hashAt)).substringBefore('?').ifEmpty { "/" }
            val hash = if (hashAt < 0) "" else rest.substring(hashAt + 1).substringBefore('?')
            return segments(path) + if (hash.isNotEmpty()) "#${segments(hash)}" else ""
        }

        private fun holdsControl(nodes: List<ScreenElement>): Boolean = nodes.any { it.role in controls || holdsControl(it.children) }

        private class Layer(
            val prefix: String,
            val entries: MutableList<String> = mutableListOf(),
            val headings: MutableList<Pair<Int, String>> = mutableListOf(),
        )

        private fun skeleton(frames: List<ScreenFrame>): List<String> {
            val result = linkedSetOf<String>()
            for (frame in frames) {
                val layers = mutableListOf<Layer>()

                fun visit(
                    nodes: List<ScreenElement>,
                    layer: Layer,
                    inRecord: Boolean,
                    inCell: Boolean,
                ) {
                    for (node in nodes) {
                        val role = node.role
                        // Child frames are observed on their own; opaque cross-origin frames add nothing.
                        if (role == "iframe" || node.unavailable) continue
                        if (role in transient) continue
                        val name = text(node.name)
                        val dialog = role == "dialog" || role == "alertdialog"
                        if (dialog && !holdsControl(node.children)) continue
                        var next = layer
                        when {
                            dialog -> {
                                next = Layer("$role>", mutableListOf("$role:$name"))
                                layers.add(next)
                            }

                            role == "heading" -> {
                                // A dialog's headings title the record it opened (the stay's room type), not the screen.
                                if (!inRecord && layer.prefix.isEmpty() && name.isNotEmpty()) {
                                    layer.headings.add((node.level ?: 0) to name)
                                }
                            }

                            // A record's own structure: neither its tabs, its table's columns nor its landmarks name the screen.
                            inCell -> {}

                            role == "tab" && name.isNotEmpty() -> {
                                layer.entries.add("tab:$name")
                                if (node.selected) layer.entries.add("selected-tab:$name")
                            }

                            role == "columnheader" && name.isNotEmpty() -> {
                                layer.entries.add("columnheader:$name")
                            }

                            role in landmarks && name.isNotEmpty() -> {
                                layer.entries.add("$role:$name")
                            }
                        }
                        // The control the pointer is held over (an opened hover menu) is part of the
                        // screen: the menu's controls exist only while it is held. A record's name is data.
                        if (node.hovered) {
                            layer.entries.add(if (inRecord || role in records || name.isEmpty()) "hover:$role" else "hover:$role:$name")
                        }
                        visit(node.children, next, inRecord || role in records, inCell || role in cells)
                    }
                }
                val page = Layer("")
                layers.add(page)
                visit(frame.tree, page, false, false)
                for (layer in layers) {
                    for ((level, names) in layer.headings.groupBy({ it.first }, { it.second })) {
                        if (names.size < REPEATED_HEADINGS) {
                            names.forEach { layer.entries.add("heading$level:$it") }
                            continue
                        }
                        // A repeated group (room cards, floor sections) is structure; the words every
                        // item shares are its UI label ("tầng"), the rest is record data.
                        val words = names.map { it.split(" ").toSet() }
                        val shared =
                            names
                                .first()
                                .split(" ")
                                .distinct()
                                .filter { word -> words.all { word in it } }
                        layer.entries.add("headings$level:${shared.joinToString(" ")}")
                    }
                    layer.entries.forEach { result.add(layer.prefix + it) }
                }
            }
            return result.sorted()
        }

        /** Screen identity of a masked snapshot; frame 0 is the top document that carries the route. */
        fun of(frames: List<ScreenFrame>): NavigationScreen {
            val top = frames.single { it.frameId == 0 }
            val route = route(top.url)
            val parts = skeleton(frames)
            // NUL never occurs in a route or a skeleton entry (control characters are removed).
            return NavigationScreen(identity(route, parts), route, parts)
        }
    }
}
