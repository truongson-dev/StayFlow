package com.diid.stayflow.pmsautomation.domain.model

/**
 * Durable target of a learned action. A control of the PMS itself keeps ranked strategies
 * (name, href, identity attribute, text, ancestor-scoped, place of an icon control among its
 * unnamed siblings with its ancestors, CSS path), each kept only when it
 * names exactly one candidate of the screen it was learned on. A record (a table row or
 * anything inside one, or one of the items whose identity attribute differs only by a number)
 * is data, not UI: its name, text and attribute values name a room or a guest and are never
 * stored; it keeps one `record` strategy (role, ancestor roles, repeated attribute patterns)
 * that the Extension resolves with the record key of its run. The Extension builds and
 * resolves the same descriptor (sync-pms/navigation/locator.ts); change both and [VERSION]
 * together. The server rebuilds it from the observed candidates, so a client cannot store a
 * target that the approved screen did not show.
 */
data class NavigationTarget(
    val role: String,
    val strategies: List<List<String>>,
) {
    companion object {
        const val VERSION = "target-v2"
        private val counter = Regex("\\p{N}+(?:[.,:/]\\p{N}+)*")

        /** Counters, times and amounts change between visits; the words around them do not. */
        fun withoutCounters(value: String) = value.replace(counter, "#")

        private fun strategies(candidate: NavigationCandidate): List<List<String>> {
            val role = candidate.role
            val name = withoutCounters(candidate.name)
            val text = withoutCounters(candidate.text)
            val href = withoutCounters(candidate.url.substringBefore('?'))
            return buildList {
                if (name.isNotEmpty()) add(listOf("name", role, name))
                if (href.isNotEmpty()) add(listOf("href", role, href))
                candidate.attributes.keys
                    .sorted()
                    .forEach { add(listOf("attr", role, it, candidate.attributes.getValue(it))) }
                if (text.isNotEmpty()) add(listOf("text", role, text))
                val ancestors = candidate.ancestors.map { "${it.role}:${withoutCounters(it.name)}" }
                if (name.isNotEmpty() || text.isNotEmpty()) add(listOf("scoped", role, name, text) + ancestors)
                if (candidate.place.isNotEmpty()) add(listOf("place", role, candidate.place) + ancestors)
                candidate.selector?.takeIf { it.isNotEmpty() }?.let { add(listOf("css", role) + it) }
            }
        }

        /** Cells of a table record. A column header is the table's own UI. */
        private val recordCells = setOf("row", "cell", "gridcell", "rowheader")

        /** Identity attributes of [candidate] that repeat across records of its role with only their numbers changed. */
        private fun repeatedPatterns(
            candidate: NavigationCandidate,
            screen: List<NavigationCandidate>,
        ): List<String> {
            val values =
                screen
                    .flatMap { item -> item.attributes.map { (key, value) -> Triple(item.role, key, withoutCounters(value)) to value } }
                    .groupBy({ it.first }, { it.second })
                    .mapValues { it.value.toSet().size }
            return candidate.attributes.keys
                .sorted()
                .map { it to withoutCounters(candidate.attributes.getValue(it)) }
                .filter { (key, pattern) -> (values[Triple(candidate.role, key, pattern)] ?: 0) > 1 }
                .map { (key, pattern) -> "$key=$pattern" }
        }

        private fun record(
            candidate: NavigationCandidate,
            screen: List<NavigationCandidate>,
        ): List<String>? {
            val roles = listOf(candidate.role) + candidate.ancestors.map { it.role }
            val patterns = repeatedPatterns(candidate, screen)
            val tableRecord = roles.any { it in recordCells } && "columnheader" !in roles
            if (!tableRecord && patterns.isEmpty()) return null
            return listOf("record", candidate.role, candidate.ancestors.joinToString(">") { it.role }) + patterns
        }

        /** The descriptor learned for [candidate] on the screen whose candidates are [screen]. */
        fun of(
            candidate: NavigationCandidate,
            screen: List<NavigationCandidate>,
        ): NavigationTarget {
            record(candidate, screen)?.let { return NavigationTarget(candidate.role, listOf(it)) }
            val counts = screen.flatMap(::strategies).groupingBy { it }.eachCount()
            return NavigationTarget(candidate.role, strategies(candidate).filter { counts[it] == 1 })
        }
    }
}
