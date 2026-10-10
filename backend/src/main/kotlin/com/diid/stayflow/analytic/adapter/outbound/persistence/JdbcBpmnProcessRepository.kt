package com.diid.stayflow.analytic.adapter.outbound.persistence

import com.diid.stayflow.analytic.domain.model.BpmnProcessDefinition
import com.diid.stayflow.analytic.domain.model.BpmnProcessSummary
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository
import org.springframework.jdbc.core.JdbcTemplate

class JdbcBpmnProcessRepository(
    private val jdbc: JdbcTemplate,
) : BpmnProcessRepository {
    override fun activeProcesses(): List<BpmnProcessSummary> =
        jdbc.query("select id, version, name, description from bpmn_processes where is_active order by name, id") { row, _ ->
            BpmnProcessSummary(row.getString("id"), row.getInt("version"), row.getString("name"), row.getString("description"))
        }

    override fun activeVersion(processId: String): Int? =
        jdbc.queryForList("select version from bpmn_processes where id=? and is_active", Int::class.java, processId).firstOrNull()

    override fun definition(
        processId: String,
        version: Int,
    ): BpmnProcessDefinition? =
        jdbc
            .query("select id, version, name, description, bpmn_file::text bpmn_xml from bpmn_processes where id=? and version=?", {
                row,
                _,
                ->
                BpmnProcessDefinition(
                    row.getString("id"),
                    row.getInt("version"),
                    row.getString("name"),
                    row.getString("description"),
                    row.getString("bpmn_xml"),
                )
            }, processId, version)
            .firstOrNull()
}
