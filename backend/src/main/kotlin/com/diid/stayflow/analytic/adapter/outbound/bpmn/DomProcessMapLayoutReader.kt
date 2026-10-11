package com.diid.stayflow.analytic.adapter.outbound.bpmn

import com.diid.stayflow.analytic.application.port.outbound.ProcessMapLayoutReader
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.model.ProcessMapBounds
import com.diid.stayflow.analytic.domain.model.ProcessMapEdge
import com.diid.stayflow.analytic.domain.model.ProcessMapLayout
import com.diid.stayflow.analytic.domain.model.ProcessMapNode
import com.diid.stayflow.analytic.domain.model.ProcessMapPoint
import org.w3c.dom.Element
import org.w3c.dom.Node
import javax.xml.XMLConstants
import javax.xml.parsers.DocumentBuilderFactory

/**
 * Joins each BPMN DI shape or edge to the semantic element it draws. Elements without a drawing, and drawings of
 * elements this reader does not know as a node or a sequence flow, are left out.
 */
class DomProcessMapLayoutReader : ProcessMapLayoutReader {
    override fun read(bpmnXml: String): ProcessMapLayout {
        val root =
            try {
                factory.newDocumentBuilder().parse(bpmnXml.byteInputStream()).documentElement
            } catch (failure: Exception) {
                throw AnalyticFailure(
                    "ANALYTIC_PROCESS_MAP_UNREADABLE",
                    AnalyticFailureKind.UNAVAILABLE,
                    "Stored BPMN definition cannot be read",
                )
            }
        val semantic = root.descendants().filter { it.namespaceURI == MODEL && it.hasAttribute("id") }.associateBy { it.getAttribute("id") }
        val nodes =
            root.descendants().filter { it.namespaceURI == DI && it.localName == "BPMNShape" }.mapNotNull { shape ->
                val element =
                    semantic[shape.getAttribute("bpmnElement")]?.takeUnless { it.localName == "sequenceFlow" } ?: return@mapNotNull null
                val bounds = shape.children().firstOrNull { it.localName == "Bounds" }?.bounds() ?: return@mapNotNull null
                ProcessMapNode(
                    element.getAttribute("id"),
                    element.localName,
                    element.name(),
                    element
                        .children()
                        .firstOrNull { it.localName.endsWith("EventDefinition") }
                        ?.localName
                        ?.removeSuffix("EventDefinition"),
                    bounds,
                    shape.labelBounds(),
                )
            }
        val edges =
            root.descendants().filter { it.namespaceURI == DI && it.localName == "BPMNEdge" }.mapNotNull { edge ->
                val flow = semantic[edge.getAttribute("bpmnElement")]?.takeIf { it.localName == "sequenceFlow" } ?: return@mapNotNull null
                ProcessMapEdge(
                    flow.getAttribute("id"),
                    flow.getAttribute("sourceRef"),
                    flow.getAttribute("targetRef"),
                    flow.name(),
                    edge.children().filter { it.localName == "waypoint" }.map { ProcessMapPoint(it.number("x"), it.number("y")) },
                    edge.labelBounds(),
                )
            }
        return ProcessMapLayout(
            nodes.sortedBy {
                CONTAINERS.indexOf(it.type).let { rank ->
                    if (rank <
                        0
                    ) {
                        CONTAINERS.size
                    } else {
                        rank
                    }
                }
            },
            edges,
        )
    }

    private fun Element.name() = getAttribute("name").takeIf { it.isNotBlank() }

    private fun Element.number(attribute: String) = getAttribute(attribute).toDouble()

    private fun Element.bounds() = ProcessMapBounds(number("x"), number("y"), number("width"), number("height"))

    private fun Element.labelBounds() =
        children()
            .firstOrNull { it.localName == "BPMNLabel" }
            ?.children()
            ?.firstOrNull {
                it.localName ==
                    "Bounds"
            }?.bounds()

    private fun Element.children(): List<Element> =
        (0 until childNodes.length)
            .map(childNodes::item)
            .filter {
                it.nodeType ==
                    Node.ELEMENT_NODE
            }.map { it as Element }

    private fun Element.descendants(): List<Element> = children().flatMap { listOf(it) + it.descendants() }

    private companion object {
        const val MODEL = "http://www.omg.org/spec/BPMN/20100524/MODEL"
        const val DI = "http://www.omg.org/spec/BPMN/20100524/DI"

        /** Painted first, outermost first. */
        val CONTAINERS = listOf("participant", "lane")

        /** Definitions are operator-authored, but nothing in them needs a DTD or an external entity. */
        val factory: DocumentBuilderFactory =
            DocumentBuilderFactory.newInstance().apply {
                isNamespaceAware = true
                setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true)
                setFeature("http://apache.org/xml/features/disallow-doctype-decl", true)
            }
    }
}
