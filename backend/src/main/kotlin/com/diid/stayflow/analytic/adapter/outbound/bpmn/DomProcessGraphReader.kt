package com.diid.stayflow.analytic.adapter.outbound.bpmn

import com.diid.stayflow.analytic.application.port.outbound.ProcessGraphReader
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.model.ProcessFlow
import com.diid.stayflow.analytic.domain.model.ProcessGraph
import com.diid.stayflow.analytic.domain.model.ProcessNode
import com.diid.stayflow.analytic.domain.model.ProcessNodeKind
import org.w3c.dom.Element
import org.w3c.dom.Node
import org.xml.sax.ErrorHandler
import org.xml.sax.SAXParseException
import javax.xml.XMLConstants
import javax.xml.parsers.DocumentBuilder
import javax.xml.parsers.DocumentBuilderFactory

/**
 * Reads the semantic part of a stored BPMN definition: the flow nodes of one process with their lane, the boundary
 * events with the activity they are attached to, and the sequence flows. A definition that holds an element this
 * reader does not know as a flow node, or that does not hold the process, is unreadable, never half read.
 */
class DomProcessGraphReader : ProcessGraphReader {
    override fun read(
        processId: String,
        version: Int,
        bpmnXml: String,
    ): ProcessGraph =
        try {
            val process = process(processId, bpmnXml)
            val lanes = lanes(process)
            val children = process.children()
            val nodes =
                children.mapNotNull { element ->
                    val kind = KINDS[element.localName] ?: return@mapNotNull null
                    ProcessNode(
                        element.getAttribute("id"),
                        kind,
                        lanes[element.getAttribute("id")],
                        element.getAttribute("attachedToRef").takeIf { it.isNotBlank() },
                        element.getAttribute("cancelActivity") != "false",
                    )
                }
            val flows =
                children.filter { it.localName == "sequenceFlow" }.map {
                    ProcessFlow(
                        it.getAttribute("id"),
                        it.getAttribute("sourceRef"),
                        it.getAttribute("targetRef"),
                    )
                }
            ProcessGraph(processId, version, nodes, flows)
        } catch (failure: Exception) {
            throw unreadable()
        }

    private fun process(
        processId: String,
        bpmnXml: String,
    ): Element {
        val root = builder().parse(bpmnXml.byteInputStream()).documentElement
        val matching =
            root.children().filter {
                it.namespaceURI == MODEL && it.localName == "process" && it.getAttribute(
                    "id",
                ) == processId
            }
        require(matching.size == 1) { "BPMN definition holds the process $processId ${matching.size} times" }
        val process = matching.single()
        val unknown =
            process.children().filter {
                it.namespaceURI == MODEL && it.localName !in KINDS && it.localName !in IGNORED
            }
        require(unknown.isEmpty()) { "BPMN element ${unknown.first().localName} is not a supported flow node" }
        return process
    }

    /** Flow node id to the id of the lane that lists it. */
    private fun lanes(process: Element): Map<String, String> =
        process
            .children()
            .filter { it.localName == "laneSet" }
            .flatMap { it.children().filter { lane -> lane.localName == "lane" } }
            .flatMap { lane ->
                lane
                    .children()
                    .filter { it.localName == "flowNodeRef" }
                    .map { it.textContent.trim() to lane.getAttribute("id") }
            }.toMap()

    private fun Element.children(): List<Element> =
        (0 until childNodes.length)
            .map(childNodes::item)
            .filter { it.nodeType == Node.ELEMENT_NODE }
            .map { it as Element }

    private fun unreadable() =
        AnalyticFailure(
            "ANALYTIC_PROCESS_GRAPH_UNREADABLE",
            AnalyticFailureKind.UNAVAILABLE,
            "Stored BPMN definition cannot be read as a process graph",
        )

    private companion object {
        const val MODEL = "http://www.omg.org/spec/BPMN/20100524/MODEL"

        val KINDS =
            mapOf(
                "userTask" to ProcessNodeKind.USER_TASK,
                "manualTask" to ProcessNodeKind.MANUAL_TASK,
                "serviceTask" to ProcessNodeKind.SERVICE_TASK,
                "exclusiveGateway" to ProcessNodeKind.EXCLUSIVE_GATEWAY,
                "parallelGateway" to ProcessNodeKind.PARALLEL_GATEWAY,
                "eventBasedGateway" to ProcessNodeKind.EVENT_BASED_GATEWAY,
                "startEvent" to ProcessNodeKind.START_EVENT,
                "endEvent" to ProcessNodeKind.END_EVENT,
                "intermediateCatchEvent" to ProcessNodeKind.INTERMEDIATE_CATCH_EVENT,
                "intermediateThrowEvent" to ProcessNodeKind.INTERMEDIATE_THROW_EVENT,
                "boundaryEvent" to ProcessNodeKind.BOUNDARY_EVENT,
            )

        /** Process children that are no flow nodes. */
        val IGNORED = setOf("sequenceFlow", "laneSet", "documentation", "extensionElements", "textAnnotation", "association", "group")

        /** Definitions are operator-authored, but nothing in them needs a DTD or an external entity. */
        fun builder(): DocumentBuilder =
            DocumentBuilderFactory
                .newInstance()
                .apply {
                    isNamespaceAware = true
                    setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true)
                    setFeature("http://apache.org/xml/features/disallow-doctype-decl", true)
                }.newDocumentBuilder()
                .apply { setErrorHandler(StrictErrorHandler) }
    }

    /** A malformed definition fails the read; the parser's own habit of printing it to stderr is not wanted. */
    private object StrictErrorHandler : ErrorHandler {
        override fun warning(exception: SAXParseException) = Unit

        override fun error(exception: SAXParseException): Unit = throw exception

        override fun fatalError(exception: SAXParseException): Unit = throw exception
    }
}
