package com.diid.stayflow.dataimport

import com.diid.stayflow.dataimport.adapter.outbound.ai.JevImportColumnModel
import com.diid.stayflow.dataimport.domain.exception.DataImportFailure
import com.diid.stayflow.dataimport.domain.exception.DataImportFailureKind
import com.diid.stayflow.dataimport.domain.model.ImportColumn
import com.diid.stayflow.dataimport.domain.model.ImportSheet
import com.diid.stayflow.dataimport.domain.model.SheetSample
import com.diid.stayflow.shared.infrastructure.openrouter.OpenRouterFailure
import com.diid.stayflow.shared.infrastructure.openrouter.OpenRouterSystemOne
import com.diid.stayflow.shared.infrastructure.openrouter.OpenRouterTask
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Duration

class JevImportColumnModelTest {
    private val mapper = ObjectMapper()
    private val sample = SheetSample(0, "Danh sách tầng", listOf("Mã", "Tên", "Ghi chú"), listOf(listOf("T1", "Tầng 1", "x")))

    private fun answers(vararg picks: Triple<String, String, Double>): JsonNode =
        mapper.valueToTree(
            mapOf(
                "answers" to
                    picks.associate { (id, choice, probability) ->
                        id to mapOf("type" to "choice", "choice" to choice, "probabilities" to mapOf(choice to probability))
                    },
            ),
        )

    private fun model(client: OpenRouterSystemOne?) = JevImportColumnModel(client, "jev-test")

    @Test fun `sheets and columns are asked in two bounded calls and a doubtful column is left out`() {
        val calls = mutableListOf<Map<String, Any>>()
        val client =
            OpenRouterSystemOne { task, modelName, body ->
                assertEquals(OpenRouterTask.DATA_IMPORT, task)
                assertEquals("jev-test", modelName)
                calls += body
                if (calls.size == 1) {
                    answers(Triple("sheet_0", "FLOORS", 0.95))
                } else {
                    answers(
                        Triple("column_0", "FLOOR_CODE", 0.9),
                        Triple("column_1", "FLOOR_NAME", 0.85),
                        Triple("column_2", "FLOOR_ORDER", 0.4),
                    )
                }
            }
        val mapping = model(client).understand(listOf(sample)).single()
        assertEquals(ImportSheet.FLOORS, mapping.sheet)
        assertEquals(mapOf(0 to ImportColumn.FLOOR_CODE, 1 to ImportColumn.FLOOR_NAME), mapping.columns)
        assertEquals(2, calls.size)
    }

    @Test fun `a sheet judged to be none of the catalogs gets no mapping and no second call`() {
        var calls = 0
        val client =
            OpenRouterSystemOne { _, _, _ ->
                calls++
                answers(Triple("sheet_0", "NONE", 0.99))
            }
        assertTrue(model(client).understand(listOf(sample)).isEmpty())
        assertEquals(1, calls)
    }

    @Test fun `two positions never feed one column and the surer one keeps it`() {
        var call = 0
        val client =
            OpenRouterSystemOne { _, _, _ ->
                if (++call == 1) {
                    answers(Triple("sheet_0", "FLOORS", 0.9))
                } else {
                    answers(
                        Triple("column_0", "FLOOR_NAME", 0.7),
                        Triple("column_1", "FLOOR_NAME", 0.9),
                        Triple("column_2", "FLOOR_CODE", 0.8),
                    )
                }
            }
        assertEquals(
            mapOf(1 to ImportColumn.FLOOR_NAME, 2 to ImportColumn.FLOOR_CODE),
            model(client).understand(listOf(sample)).single().columns,
        )
    }

    @Test fun `an answer outside the offered options, such as a code StayFlow generates, makes the understanding unavailable`() {
        var call = 0
        val client =
            OpenRouterSystemOne { _, _, _ ->
                if (++call == 1) {
                    answers(Triple("sheet_0", "ITEMS", 0.9))
                } else {
                    answers(
                        Triple("column_0", "ITEM_CODE", 0.9),
                        Triple("column_1", "ITEM_NAME", 0.9),
                        Triple("column_2", "FLOOR_NAME", 0.9),
                    )
                }
            }
        assertThrows(DataImportFailure::class.java) { model(client).understand(listOf(sample)) }
    }

    @Test fun `no client, a provider failure, a malformed answer or running out of time all say use the template`() {
        fun code(model: JevImportColumnModel) =
            assertThrows(DataImportFailure::class.java) {
                model.understand(listOf(sample))
            }.also { assertEquals(DataImportFailureKind.UNAVAILABLE, it.kind) }.code
        assertEquals("DATA_IMPORT_UNDERSTANDING_UNAVAILABLE", code(model(null)))
        assertEquals("DATA_IMPORT_UNDERSTANDING_UNAVAILABLE", code(model(OpenRouterSystemOne { _, _, _ -> throw OpenRouterFailure() })))
        assertEquals("DATA_IMPORT_UNDERSTANDING_UNAVAILABLE", code(model(OpenRouterSystemOne { _, _, _ -> mapper.createObjectNode() })))
        var now = 0L
        val slow =
            JevImportColumnModel(
                OpenRouterSystemOne { _, _, _ ->
                    now += Duration.ofSeconds(90).toNanos()
                    answers(Triple("sheet_0", "FLOORS", 0.95))
                },
                "jev-test",
                clock = { now },
            )
        assertEquals("DATA_IMPORT_UNDERSTANDING_UNAVAILABLE", code(slow))
    }

    @Test fun `every question names the sheet or column it asks about, so no two questions of a call read alike`() {
        val bodies = mutableListOf<Map<*, *>>()
        val other = SheetSample(1, "Room List", listOf("Room #", "Level"), listOf(listOf("B101", "B1")))
        val client =
            OpenRouterSystemOne { _, _, body ->
                bodies += body
                if (bodies.size == 1) {
                    answers(Triple("sheet_0", "FLOORS", 0.95), Triple("sheet_1", "NONE", 0.9))
                } else {
                    answers(*Array(3) { Triple("column_$it", "NONE", 0.9) })
                }
            }
        model(client).understand(listOf(sample, other))

        fun instructions(body: Map<*, *>) =
            (body["questions"] as Map<*, *>).mapValues { (_, question) -> (question as Map<*, *>)["instructions"] as String }
        val sheets = instructions(bodies[0])
        val columns = instructions(bodies[1])
        assertEquals(sheets.size, sheets.values.toSet().size)
        assertEquals(columns.size, columns.values.toSet().size)
        assertTrue("position 1" in sheets.getValue("sheet_1") && "\"Room List\"" in sheets.getValue("sheet_1"))
        assertTrue("position 2" in columns.getValue("column_2") && "\"Ghi chú\"" in columns.getValue("column_2"))
    }

    @Test fun `only names headers and a few rows are sent`() {
        var sent = ""
        val client =
            OpenRouterSystemOne { _, _, body ->
                sent += mapper.writeValueAsString(body)
                answers(Triple("sheet_0", "NONE", 0.9))
            }
        val wide = sample.copy(rows = List(50) { listOf("secret-$it", "b", "c") })
        model(client).understand(listOf(wide))
        assertTrue("secret-2" in sent)
        assertTrue("secret-3" !in sent)
    }
}
