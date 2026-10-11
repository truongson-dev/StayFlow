package com.diid.stayflow.analytic

import com.diid.stayflow.analytic.adapter.outbound.bpmn.DomProcessMapLayoutReader
import com.diid.stayflow.analytic.adapter.outbound.persistence.JdbcBpmnProcessRepository
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestProcess
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DriverManagerDataSource

@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@org.junit.jupiter.api.Tag("integration")
class ProcessMapPostgresTest {
    private lateinit var jdbc: JdbcTemplate

    @BeforeEach fun setup() {
        val url = System.getenv("AUTH_TEST_DATABASE_URL")
        val scoped =
            url + (if (url.contains('?')) "&" else "?") + "currentSchema=analytic_map_test"
        val source =
            DriverManagerDataSource(scoped, System.getenv("AUTH_TEST_DATABASE_USERNAME"), System.getenv("AUTH_TEST_DATABASE_PASSWORD"))
        Flyway
            .configure()
            .dataSource(source)
            .schemas("analytic_map_test")
            .defaultSchema("analytic_map_test")
            .load()
            .migrate()
        jdbc = JdbcTemplate(source)
    }

    @Test fun `the seeded version 1 definition draws every element cases are recorded against`() {
        val processes = JdbcBpmnProcessRepository(jdbc)
        val definition = processes.definition(GuestServiceRequestProcess.ID, 1)!!
        val layout = DomProcessMapLayoutReader().read(definition.bpmnXml)
        assertEquals(listOf("participant", "lane", "lane", "lane"), layout.nodes.take(4).map { it.type })
        val drawn = layout.nodes.map { it.id }.toSet()
        val recorded =
            with(GuestServiceRequestProcess) {
                listOf(
                    START_SERVICE_NEEDED,
                    BEGIN_REQUEST,
                    INPUT_METHOD,
                    TYPE_TEXT_REQUEST,
                    MERGE_REQUEST_INPUT,
                    LOCATE_ROOM_AND_FILTER_STAFF,
                    BROADCAST_REQUEST,
                    AWAIT_FIRST_CLAIM,
                    TASK_CLAIMED,
                    REMINDER_DUE,
                    SEND_REMINDER,
                    AWAIT_SECOND_CLAIM,
                    ESCALATION_DUE,
                    RECEPTION_ASSIGN_STAFF,
                    PERFORM_SERVICE,
                    NOTIFY_GUEST_COMPLETION,
                    END_REQUEST_COMPLETED,
                )
            }
        assertEquals(emptyList<String>(), recorded.filterNot(drawn::contains))
        assertEquals(
            listOf("timer", "timer"),
            layout.nodes
                .filter {
                    it.id in
                        setOf(GuestServiceRequestProcess.REMINDER_DUE, GuestServiceRequestProcess.ESCALATION_DUE)
                }.map { it.eventDefinition },
        )
        assertEquals(20, layout.edges.size)
        assertTrue(layout.edges.all { it.waypoints.size >= 2 && it.sourceId in drawn && it.targetId in drawn })

        // R6-web-15: the map reads in plain Vietnamese, no English left over.
        val names = layout.nodes.associate { it.id to it.name }
        assertEquals(listOf("Nhân viên buồng phòng", "Lễ tân", "Khách hàng"), layout.nodes.filter { it.type == "lane" }.map { it.name })
        assertEquals("Phân phối thông minh: chờ nhân viên nhận việc", names[GuestServiceRequestProcess.BROADCAST_REQUEST])
        assertEquals("Lễ tân nhận cảnh báo: chỉ định nhân viên cụ thể", names[GuestServiceRequestProcess.RECEPTION_ASSIGN_STAFF])
        val labels = names.values.filterNotNull() + layout.edges.mapNotNull { it.name }
        assertEquals(25, labels.size)
        val english = Regex("broadcast|alarm|voice|housekeep|quest|reception", RegexOption.IGNORE_CASE)
        assertEquals(emptyList<String>(), labels.filter { english.containsMatchIn(it) })

        // R7-15: the two input gateways keep their longer names apart. Viewers wrap an outside label at no less than
        // 120 units around the centre of its box, and the merge label sits right of its gateway's outgoing flow.
        val labelled = layout.nodes.associateBy { it.id }
        val choice = labelled.getValue(GuestServiceRequestProcess.INPUT_METHOD).labelBounds!!
        val merge = labelled.getValue(GuestServiceRequestProcess.MERGE_REQUEST_INPUT)
        val mergeLabel = merge.labelBounds!!
        val outgoing =
            layout.edges
                .single { it.sourceId == merge.id }
                .waypoints
                .maxOf { it.x }
        val choiceRight = choice.x + choice.width / 2 + maxOf(choice.width, 120.0) / 2
        val mergeLeft = mergeLabel.x + mergeLabel.width / 2 - maxOf(mergeLabel.width, 120.0) / 2
        assertTrue(mergeLeft > outgoing, "merge label $mergeLabel crosses its outgoing flow")
        assertTrue(mergeLeft > choiceRight, "gateway labels $choice and $mergeLabel meet")
    }

    @Test fun `the active version 2 definition draws version 1 plus the entry gateway and the back boundary`() {
        val processes = JdbcBpmnProcessRepository(jdbc)
        assertEquals(GuestServiceRequestProcess.WALKED_FROM_VERSION, processes.activeVersion(GuestServiceRequestProcess.ID))
        val v1 = DomProcessMapLayoutReader().read(processes.definition(GuestServiceRequestProcess.ID, 1)!!.bpmnXml)
        val v2 = DomProcessMapLayoutReader().read(processes.definition(GuestServiceRequestProcess.ID, 2)!!.bpmnXml)
        assertEquals(
            setOf(GuestServiceRequestProcess.REQUEST_ENTRY, "Event_BackFromTypeText"),
            v2.nodes.map { it.id }.toSet() - v1.nodes.map { it.id }.toSet(),
        )
        assertEquals(emptySet<String>(), v1.nodes.map { it.id }.toSet() - v2.nodes.map { it.id }.toSet())
        assertEquals(v1.edges.size + 2, v2.edges.size)
        assertTrue(v2.edges.all { it.waypoints.size >= 2 })
        val names = v2.nodes.associate { it.id to it.name }
        assertEquals("Vào bước nhập yêu cầu", names[GuestServiceRequestProcess.REQUEST_ENTRY])
        assertEquals("Quay lại", names["Event_BackFromTypeText"])
        assertEquals("Khách nhận thông báo dịch vụ hoàn tất", names[GuestServiceRequestProcess.NOTIFY_GUEST_COMPLETION])
        val english = Regex("broadcast|alarm|voice|housekeep|quest|reception", RegexOption.IGNORE_CASE)
        assertEquals(
            emptyList<String>(),
            (names.values.filterNotNull() + v2.edges.mapNotNull { it.name }).filter { english.containsMatchIn(it) },
        )
        val labelled = v2.nodes.associateBy { it.id }
        val choice = labelled.getValue(GuestServiceRequestProcess.INPUT_METHOD).labelBounds!!
        val mergeLabel = labelled.getValue(GuestServiceRequestProcess.MERGE_REQUEST_INPUT).labelBounds!!
        assertTrue(
            mergeLabel.x + mergeLabel.width / 2 - maxOf(mergeLabel.width, 120.0) / 2 >
                choice.x + choice.width / 2 + maxOf(choice.width, 120.0) / 2,
        )
    }

    @Test fun `staff task definition draws its recorded nodes and transitions`() {
        val definition = JdbcBpmnProcessRepository(jdbc).definition("Process_StaffTask", 1)!!
        val layout = DomProcessMapLayoutReader().read(definition.bpmnXml)
        assertEquals(
            setOf("StartEvent_TaskCreated", "Task_AwaitAssignee", "Task_PerformWork", "EndEvent_WorkCompleted"),
            layout.nodes.map { it.id }.toSet(),
        )
        assertEquals(setOf("Flow_CreatedToAwait", "Flow_AwaitToPerform", "Flow_PerformToEnd"), layout.edges.map { it.id }.toSet())
    }

    @Test fun `only active definitions are listed and each names its active version`() {
        val processes = JdbcBpmnProcessRepository(jdbc)
        val listed = processes.activeProcesses()
        // BPMN-04 adds check-in and checkout; the list is ordered by the Vietnamese name.
        assertEquals(
            listOf(
                "Process_StaffTask" to "Công việc nội bộ và dọn phòng",
                "Process_CheckIn" to "Nhận phòng",
                GuestServiceRequestProcess.ID to "Tiếp nhận và xử lý yêu cầu dịch vụ phòng",
                "Process_Checkout" to "Trả phòng",
            ),
            listed.map { it.id to it.name },
        )
        for (process in listed) assertEquals(processes.activeVersion(process.id), process.version)
    }

    @Test fun `only the manager template is seeded with the process map permission`() {
        assertEquals(
            listOf("manager"),
            jdbc.queryForList(
                "select role_code from authorization_role_template_permissions where " +
                    "permission_code='analytic.process.monitor' order by role_code",
                String::class.java,
            ),
        )
        assertEquals(
            true,
            jdbc.queryForObject(
                "select staff_assignable and is_active from authorization_permissions where code='analytic.process.monitor'",
                Boolean::class.java,
            ),
        )
    }
}
