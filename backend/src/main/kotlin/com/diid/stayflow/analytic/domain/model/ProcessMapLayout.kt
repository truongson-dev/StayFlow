package com.diid.stayflow.analytic.domain.model

data class ProcessMapBounds(
    val x: Double,
    val y: Double,
    val width: Double,
    val height: Double,
)

data class ProcessMapPoint(
    val x: Double,
    val y: Double,
)

/**
 * [type] is the BPMN element name as written in the definition (`userTask`, `eventBasedGateway`, `lane`, ...),
 * so a new element kind needs no contract change. [eventDefinition] tells a timer from a message event.
 */
data class ProcessMapNode(
    val id: String,
    val type: String,
    val name: String?,
    val eventDefinition: String?,
    val bounds: ProcessMapBounds,
    val labelBounds: ProcessMapBounds?,
)

data class ProcessMapEdge(
    val id: String,
    val sourceId: String,
    val targetId: String,
    val name: String?,
    val waypoints: List<ProcessMapPoint>,
    val labelBounds: ProcessMapBounds?,
)

/** The drawing stored in a BPMN definition, in diagram coordinates. Pools and lanes come first so they paint below flow nodes. */
data class ProcessMapLayout(
    val nodes: List<ProcessMapNode>,
    val edges: List<ProcessMapEdge>,
)
