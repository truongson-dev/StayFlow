package com.diid.stayflow.analytic.adapter.outbound.diflow

import com.diid.stayflow.analytic.domain.model.ProcessEvent

/**
 * Anti-corruption layer from the local outbox fact to the DiFlow ingestion payload.
 * Field names follow the diflow_outbox columns; `client_source` is DiFlow's `source`.
 */
class DiflowEventPayloadMapper {
    fun payload(event: ProcessEvent): Map<String, Any?> =
        linkedMapOf(
            "schema_version" to event.schemaVersion,
            "source" to event.clientSource,
            "accommodation_id" to event.accommodationId,
            "process_id" to event.processId,
            "process_version" to event.processVersion,
            "case_id" to event.caseId,
            "event_id" to event.eventId,
            "sequence" to event.sequence,
            "element_id" to event.elementId,
            "element_instance_id" to event.elementInstanceId,
            "lifecycle" to event.lifecycle.name,
            "incoming_flow_ids" to event.incomingFlowIds,
            "occurred_at" to event.occurredAt.toString(),
            "actor_id" to event.actorId,
            "attributes" to event.attributes,
        )
}
