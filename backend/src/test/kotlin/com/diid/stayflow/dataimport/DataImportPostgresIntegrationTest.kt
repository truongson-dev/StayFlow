package com.diid.stayflow.dataimport

import com.diid.stayflow.authentication.LoginIdentityFixture
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.dataimport.application.port.outbound.ImportUnitOfWork
import com.diid.stayflow.dataimport.domain.exception.DataImportFailure
import com.diid.stayflow.dataimport.domain.exception.DataImportFailureKind
import com.diid.stayflow.shared.testing.CapturedVerificationEmail
import com.diid.stayflow.staff.fixture.startFixtureDuty
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.apache.poi.ss.usermodel.Cell
import org.apache.poi.ss.usermodel.FillPatternType
import org.apache.poi.xssf.usermodel.XSSFCellStyle
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Import
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.mock.web.MockMultipartFile
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import java.io.ByteArrayOutputStream
import java.util.Base64

@SpringBootTest
@AutoConfigureMockMvc
@Import(CapturedVerificationEmail.Adapters::class)
@EnabledIfEnvironmentVariable(named = "AUTH_TEST_DATABASE_URL", matches = ".+")
@Tag("integration")
class DataImportPostgresIntegrationTest
    @Autowired
    constructor(
        private val mvc: MockMvc,
        private val json: ObjectMapper,
        private val mail: CapturedVerificationEmail,
        private val jdbc: JdbcTemplate,
        private val passwords: PasswordHasher,
        private val work: ImportUnitOfWork,
    ) {
        companion object {
            @JvmStatic @DynamicPropertySource
            fun properties(registry: DynamicPropertyRegistry) {
                registry.add("guest.data-protection.key-id") { "test-1" }
                registry.add("guest.data-protection.key") {
                    com.diid.stayflow.guest.GuestFixtures
                        .key(4)
                }
                registry.add("guest.identity-hash-key") {
                    com.diid.stayflow.guest.GuestFixtures
                        .key(5)
                }
                registry.add("spring.datasource.url") { System.getenv("AUTH_TEST_DATABASE_URL") }
                registry.add("spring.datasource.username") { System.getenv("AUTH_TEST_DATABASE_USERNAME") }
                registry.add("spring.datasource.password") { System.getenv("AUTH_TEST_DATABASE_PASSWORD") }
                registry.add("authentication.access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 1 }) }
                registry.add("authentication.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-access-key") { Base64.getEncoder().encodeToString(ByteArray(32) { 2 }) }
                registry.add("reservation.guest-app-url") { "https://guest.example.test/" }
                registry.add("authentication.secret-pepper") { Base64.getEncoder().encodeToString(ByteArray(32) { 3 }) }
                registry.add("einvoice.data-protection.key-id") { "test-1" }
                registry.add("einvoice.data-protection.key") { Base64.getEncoder().encodeToString(ByteArray(32) { 9 }) }
            }

            private const val XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        }

        private lateinit var owner: String
        private lateinit var viewer: String
        private lateinit var otherOwner: String
        private val base = "/api/dataimport/accommodations/hotel-a"

        @BeforeEach fun seed() {
            jdbc.execute(
                "TRUNCATE reservation_stay_history, accommodation_owner, auth_login_identities, auth_refresh_sessions, auth_challenges, " +
                    "reservations, rooms, floors, room_statuses CASCADE",
            )
            val hash = passwords.passwordHash("correct-password-123")
            for (id in listOf("owner-a", "owner-b")) {
                jdbc.update(
                    "insert into accommodation_owner(id,email,login_identity_id,name,is_active,created_at,updated_at) " +
                        "values (?,?,?,?,true,now(),now())",
                    id,
                    "$id@example.test",
                    LoginIdentityFixture.forEmail(jdbc, "$id@example.test", hash),
                    id,
                )
            }
            for ((id, ownerId) in listOf("hotel-a" to "owner-a", "hotel-b" to "owner-b")) {
                jdbc.update(
                    "insert into accommodations(id,owner_id,name,code,type,status,pms_profile_id,created_at,updated_at) " +
                        "values (?,?,?,?,'test','active','StayFlow',now(),now())",
                    id,
                    ownerId,
                    id,
                    id,
                )
                for (status in listOf("READY", "DIRTY", "MAINTENANCE")) {
                    jdbc.update(
                        "insert into room_statuses(id,accommodation_id,code,name,created_at,updated_at) values (?,?,?,?,now(),now())",
                        "$status-$id",
                        id,
                        status,
                        status,
                    )
                }
            }
            staff("viewer", listOf("property.floor.read"))
            com.diid.stayflow.subscription.SubscribedPropertyFixture
                .assignExisting(jdbc)
            owner = login("OWNER", "owner-a@example.test", null)
            otherOwner = login("OWNER", "owner-b@example.test", null)
            viewer = login("STAFF", "viewer@example.test", "hotel-a")
        }

        private fun workbook(vararg sheets: Pair<String, List<List<String>>>): ByteArray =
            XSSFWorkbook().use { book ->
                sheets.forEach { (name, rows) ->
                    val sheet = book.createSheet(name)
                    rows.forEachIndexed { r, cells ->
                        val row = sheet.createRow(r)
                        cells.forEachIndexed { c, text -> if (text.isNotEmpty()) row.createCell(c).setCellValue(text) }
                    }
                }
                ByteArrayOutputStream().also { book.write(it) }.toByteArray()
            }

        private val file =
            workbook(
                "Tầng" to listOf(listOf("Mã tầng *", "Tên tầng *"), listOf("T1", "Tầng 1"), listOf("T2", "Tầng 2")),
                "Hạng phòng" to
                    listOf(
                        listOf(
                            "Mã hạng phòng *",
                            "Tên hạng phòng *",
                            "Người lớn tiêu chuẩn",
                            "Giá theo ngày",
                            "Giá giờ đầu",
                            "Giá mỗi giờ tiếp theo",
                            "Giá qua đêm",
                        ),
                        listOf("DLX", "Deluxe", "2", "500.000", "100.000", "50.000", "400.000"),
                        listOf("STD", "Standard", "1", "300000", "", "", ""),
                    ),
                "Phòng" to
                    listOf(
                        listOf("Mã phòng *", "Hạng phòng", "Tầng"),
                        listOf("101", "DLX", "T1"),
                        listOf("102", "Deluxe", "Tầng 2"),
                        listOf("103", "NOPE", "T1"),
                    ),
                "Mặt hàng" to
                    listOf(
                        listOf("Tên mặt hàng *", "Loại", "Nhóm", "Đơn vị tính", "Giá bán (VND)"),
                        listOf("Nước suối", "Hàng hóa", "Minibar", "chai", "10000"),
                        listOf("Giặt ủi", "Dịch vụ", "Giặt ủi", "", "50000"),
                        listOf("Bia", "Hàng hóa", "Ăn uống", "", "20000"),
                    ),
                "Nhà cung cấp" to listOf(listOf("Tên nhà cung cấp *", "Số điện thoại"), listOf("Công ty A", "0901000001")),
            )

        private fun count(table: String) = jdbc.queryForObject("select count(*) from $table", Long::class.java)!!

        private fun preview(
            bytes: ByteArray,
            token: String?,
            scope: String = "hotel-a",
            source: String = "TEMPLATE",
            expected: Int = 200,
        ): JsonNode =
            call(
                multipart("/api/dataimport/accommodations/$scope/preview")
                    .file(MockMultipartFile("file", "du-lieu.xlsx", XLSX, bytes))
                    .param("source", source),
                token,
                null,
                expected,
            )

        @Test fun `preview judges every row with the owning contexts' rules and saves nothing`() {
            val report = preview(file, owner)
            assertFalse(report["applied"].asBoolean())
            // 2 floors + 1 room type (the other lacks prices) + 2 rooms + 2 items (service gets its default unit) + 1 supplier.
            assertEquals(8, report["add"].asInt())
            val errors = report["errors"].associateBy { it["sheet"].asText() to it["row"].asInt() }
            assertEquals(setOf("ROOM_TYPES" to 3, "ROOMS" to 4, "ITEMS" to 4), errors.keys)
            assertEquals("PRICE_FIRST_HOUR", errors.getValue("ROOM_TYPES" to 3)["column"].asText())
            assertEquals("DATA_IMPORT_REFERENCE_MISSING", errors.getValue("ROOMS" to 4)["code"].asText())
            assertEquals("ITEM_UNIT", errors.getValue("ITEMS" to 4)["column"].asText())
            for (table in listOf("floors", "room_types", "rooms", "catalog_items", "suppliers", "room_type_rates")) {
                assertEquals(0, count(table), table)
            }
        }

        @Test fun `apply writes nothing when any confirmed row fails and everything when none does`() {
            val rows = preview(file, owner)["rows"]
            val failing = json.createArrayNode().addAll(rows as com.fasterxml.jackson.databind.node.ArrayNode)
            failing
                .addObject()
                .put(
                    "sheet",
                    "ROOMS",
                ).put("number", 9)
                .putObject("cells")
                .put("ROOM_CODE", "999")
                .put("ROOM_ROOM_TYPE", "NOPE")
                .put("ROOM_FLOOR", "T1")
            val refused = call(post("$base/apply"), owner, mapOf("rows" to failing), 200)
            assertFalse(refused["applied"].asBoolean())
            assertEquals(1, refused["error"].asInt())
            for (table in listOf("floors", "room_types", "rooms", "catalog_items", "suppliers", "room_type_rates")) {
                assertEquals(0, count(table), table)
            }
            val applied = call(post("$base/apply"), owner, mapOf("rows" to rows), 200)
            assertTrue(applied["applied"].asBoolean(), applied.toString())
            assertEquals(2, count("floors"))
            assertEquals(1, count("room_types"))
            assertEquals(1, count("room_type_rates"))
            assertEquals(2, count("rooms"))
            assertEquals(2, count("catalog_items"))
            assertEquals(1, count("suppliers"))
            assertEquals("lần", jdbc.queryForObject("select unit from catalog_items where name='Giặt ủi'", String::class.java))
            assertEquals(2, jdbc.queryForObject("select standard_adult from room_types where code='DLX'", Int::class.java))
            assertEquals(
                setOf("READY-hotel-a"),
                jdbc.queryForList("select room_status_id from rooms", String::class.java).toSet(),
            )
        }

        @Test fun `importing the same file again changes nothing and the downloaded template reads back as unchanged`() {
            val rows = preview(file, owner)["rows"]
            call(post("$base/apply"), owner, mapOf("rows" to rows), 200)
            val again = preview(file, owner)
            assertEquals(0, again["add"].asInt())
            assertEquals(0, again["change"].asInt())
            val template = raw(get("$base/template"), owner)
            assertEquals(200, template.status)
            assertTrue(template.contentType!!.startsWith(XLSX))
            val reread = preview(template.contentAsByteArray, owner)
            assertEquals(0, reread["error"].asInt(), reread.toString())
            assertEquals(0, reread["add"].asInt() + reread["change"].asInt())
            assertEquals(8, reread["unchanged"].asInt())
        }

        @Test fun `an existing record is changed by code and a blank cell keeps its value`() {
            call(post("$base/apply"), owner, mapOf("rows" to preview(file, owner)["rows"]), 200)
            val changed =
                preview(
                    workbook(
                        "Tầng" to listOf(listOf("Mã tầng *", "Tên tầng *"), listOf("t1", "Tầng trệt")),
                        "Hạng phòng" to
                            listOf(
                                listOf(
                                    "Mã hạng phòng *",
                                    "Tên hạng phòng *",
                                    "Giá theo ngày",
                                    "Giá giờ đầu",
                                    "Giá mỗi giờ tiếp theo",
                                    "Giá qua đêm",
                                ),
                                listOf("DLX", "Deluxe", "600000", "100000", "50000", "400000"),
                            ),
                    ),
                    owner,
                )
            assertEquals(2, changed["change"].asInt(), changed.toString())
            call(post("$base/apply"), owner, mapOf("rows" to changed["rows"]), 200)
            assertEquals("Tầng trệt", jdbc.queryForObject("select name from floors where code='T1'", String::class.java))
            assertEquals(2, jdbc.queryForObject("select standard_adult from room_types where code='DLX'", Int::class.java))
            assertEquals(600_000L, jdbc.queryForObject("select price_day from room_type_rates", Long::class.java))
        }

        @Test fun `permissions scope and PMS mode decide who may import`() {
            call(get("$base/template"), null, expected = 401)
            assertEquals(403, raw(get("$base/template"), viewer).status)
            assertEquals(404, raw(get("$base/template"), otherOwner).status)
            jdbc.update("update accommodations set pms_profile_id='EXTERNAL' where id='hotel-a'")
            val external = preview(file, owner, expected = 409)
            assertEquals("DATA_IMPORT_PMS_MODE_EXTERNAL", external["code"].asText())
            assertEquals(
                "DATA_IMPORT_PMS_MODE_EXTERNAL",
                call(post("$base/apply"), owner, mapOf("rows" to emptyList<Any>()), 409)["code"].asText(),
            )
            assertEquals(0, count("floors"))
        }

        /** The plan without the "Dịch vụ & kho" cluster: the items and suppliers can be read but not managed. */
        private fun withoutServicesAndStock() {
            jdbc.update(
                "delete from subscription_plan_entitlements where plan_version_id='operational-fixture-v1' and permission_code in " +
                    "('inventory.supplier.manage','inventory.item.manage','inventory.document.create','inventory.service_order.create')",
            )
        }

        private fun sheetNames(bytes: ByteArray): List<String> = XSSFWorkbook(bytes.inputStream()).use { book -> book.map { it.sheetName } }

        @Test fun `a hotel whose plan lacks services and stock imports its rooms and is refused the items and suppliers`() {
            withoutServicesAndStock()
            val template = raw(get("$base/template"), owner)
            assertEquals(200, template.status)
            assertEquals(listOf("Hướng dẫn", "Tầng", "Hạng phòng", "Phòng"), sheetNames(template.contentAsByteArray))
            val report = preview(file, owner)
            // 2 floors + 1 room type (the other lacks prices) + 2 rooms; the items and the supplier are not even judged.
            assertEquals(5, report["add"].asInt(), report.toString())
            assertEquals(setOf("ROOM_TYPES" to 3, "ROOMS" to 4), report["errors"].map { it["sheet"].asText() to it["row"].asInt() }.toSet())
            assertEquals(
                mapOf("Mặt hàng" to "DATA_IMPORT_SHEET_NOT_ALLOWED", "Nhà cung cấp" to "DATA_IMPORT_SHEET_NOT_ALLOWED"),
                report["skipped"].associate { it["name"].asText() to it["code"].asText() },
            )
            assertEquals(setOf("FLOORS", "ROOM_TYPES", "ROOMS"), report["rows"].map { it["sheet"].asText() }.toSet())
            val applied = call(post("$base/apply"), owner, mapOf("rows" to report["rows"]), 200)
            assertTrue(applied["applied"].asBoolean(), applied.toString())
            assertEquals(2, count("floors"))
            assertEquals(2, count("rooms"))
            assertEquals(0, count("catalog_items"))
            assertEquals(0, count("suppliers"))
        }

        @Test fun `a confirmed row of a sheet the plan lacks refuses the whole request and saves nothing`() {
            withoutServicesAndStock()
            val rows =
                json.createArrayNode().apply {
                    addObject()
                        .put(
                            "sheet",
                            "FLOORS",
                        ).put("number", 2)
                        .putObject("cells")
                        .put("FLOOR_CODE", "T1")
                        .put("FLOOR_NAME", "Tầng 1")
                    addObject()
                        .put("sheet", "ITEMS")
                        .put("number", 2)
                        .putObject("cells")
                        .put("ITEM_NAME", "Bia")
                        .put("ITEM_TYPE", "GOODS")
                        .put("ITEM_GROUP", "FNB")
                        .put("ITEM_UNIT", "lon")
                        .put("ITEM_PRICE", "20000")
                }
            val refused = call(post("$base/apply"), owner, mapOf("rows" to rows), 403)
            assertEquals("DATA_IMPORT_SHEET_NOT_ALLOWED", refused["code"].asText())
            assertEquals("ITEMS", refused["params"]["sheet"].asText())
            assertEquals(0, count("floors"))
            assertEquals(0, count("catalog_items"))
        }

        @Test fun `a staff member imports only the sheets their permissions cover`() {
            staff(
                "floorkeeper",
                listOf(
                    "property.floor.read",
                    "property.room_type.read",
                    "property.room.read",
                    "property.room_status.read",
                    "property.floor.create",
                    "property.floor.update",
                ),
            )
            val keeper = login("STAFF", "floorkeeper@example.test", "hotel-a")
            val template = raw(get("$base/template"), keeper)
            assertEquals(200, template.status)
            assertEquals(listOf("Hướng dẫn", "Tầng"), sheetNames(template.contentAsByteArray))
            val report = preview(file, keeper)
            assertEquals(2, report["add"].asInt(), report.toString())
            assertEquals(0, report["error"].asInt())
            assertEquals(
                setOf("Hạng phòng", "Phòng", "Mặt hàng", "Nhà cung cấp"),
                report["skipped"].map { it["name"].asText() }.toSet(),
            )
            val room = json.createArrayNode()
            room
                .addObject()
                .put("sheet", "ROOMS")
                .put("number", 2)
                .putObject("cells")
                .put("ROOM_CODE", "101")
            call(post("$base/apply"), keeper, mapOf("rows" to room), 403)
            assertEquals(0, count("rooms"))
        }

        /** Other systems' room types often lack the hourly prices; the rooms that point at them fail with them. */
        private val gaps =
            workbook(
                "Tầng" to listOf(listOf("Mã tầng *", "Tên tầng *"), listOf("T1", "Tầng 1")),
                "Hạng phòng" to
                    listOf(
                        listOf("Mã hạng phòng *", "Tên hạng phòng *", "Giá theo ngày"),
                        listOf("DLX", "Deluxe", "500000"),
                    ),
                "Phòng" to
                    listOf(
                        listOf("Mã phòng *", "Hạng phòng", "Tầng"),
                        listOf("101", "DLX", "T1"),
                        listOf("102", "DLX", "T1"),
                        listOf("103", "Suite", ""),
                    ),
            )

        private fun xlsx(
            bytes: ByteArray,
            edit: (XSSFWorkbook) -> Unit = {},
        ): ByteArray =
            XSSFWorkbook(bytes.inputStream()).use { book ->
                edit(book)
                ByteArrayOutputStream().also { book.write(it) }.toByteArray()
            }

        private fun isFlagged(cell: Cell) = (cell.cellStyle as XSSFCellStyle).fillPattern == FillPatternType.SOLID_FOREGROUND

        /** The coloured cells as `sheet row: header`. */
        private fun flagged(bytes: ByteArray): Set<String> =
            XSSFWorkbook(bytes.inputStream()).use { book ->
                book
                    .flatMap { sheet ->
                        sheet.drop(1).flatMap { row ->
                            row
                                .filter {
                                    isFlagged(
                                        it,
                                    )
                                }.map { "${sheet.sheetName} ${row.rowNum + 1}: ${sheet.getRow(0).getCell(it.columnIndex)}" }
                        }
                    }.toSet()
            }

        private fun readFile(
            report: JsonNode,
            token: String?,
        ) = raw(
            post("$base/read-file").contentType(MediaType.APPLICATION_JSON).content(
                json.writeValueAsBytes(
                    mapOf("rows" to report["readRows"]),
                ),
            ),
            token,
        )

        @Test fun `the file read from an incomplete file is a template that goes back in once the coloured cells are filled`() {
            val first = preview(gaps, owner)
            assertEquals(
                setOf("ROOM_TYPES" to 2, "ROOMS" to 2, "ROOMS" to 3, "ROOMS" to 4),
                first["errors"].map { it["sheet"].asText() to it["row"].asInt() }.toSet(),
            )
            // Every row read comes back, the refused ones with their cells; rows holds only the one that would be imported.
            assertEquals(listOf("FLOORS"), first["rows"].map { it["sheet"].asText() })
            assertEquals(5, first["readRows"].size())

            val response = readFile(first, owner)
            assertEquals(200, response.status)
            assertTrue(response.contentType!!.startsWith(XLSX))
            val read = response.contentAsByteArray
            assertEquals(listOf("Hướng dẫn", "Tầng", "Hạng phòng", "Phòng", "Mặt hàng", "Nhà cung cấp"), sheetNames(read))
            assertEquals(
                setOf(
                    "Hạng phòng 2: Giá giờ đầu",
                    "Hạng phòng 2: Giá mỗi giờ tiếp theo",
                    "Hạng phòng 2: Giá qua đêm",
                    // 101 and 102 name a type that is in the file: fine once it is fixed. 103 names none and has no floor.
                    "Phòng 4: Hạng phòng",
                    "Phòng 4: Tầng",
                ),
                flagged(read),
            )
            for (table in listOf("floors", "room_types", "rooms", "room_type_rates")) assertEquals(0, count(table), table)

            val unfilled = preview(read, owner)
            assertEquals(
                first["errors"].map { Triple(it["sheet"].asText(), it["code"].asText(), it["column"].asText()) }.toSet(),
                unfilled["errors"].map { Triple(it["sheet"].asText(), it["code"].asText(), it["column"].asText()) }.toSet(),
            )

            val filled =
                xlsx(read) { book ->
                    val types = book.getSheet("Hạng phòng").getRow(1)
                    listOf("Giá giờ đầu", "Giá mỗi giờ tiếp theo", "Giá qua đêm").forEach { header ->
                        val column = book.getSheet("Hạng phòng").getRow(0).indexOfFirst { it.stringCellValue == header }
                        types.getCell(column).setCellValue(100000.0)
                    }
                    val rooms = book.getSheet("Phòng").getRow(3)
                    val header = book.getSheet("Phòng").getRow(0).map { it.stringCellValue }
                    rooms.getCell(header.indexOf("Hạng phòng")).setCellValue("DLX")
                    rooms.getCell(header.indexOf("Tầng")).setCellValue("T1")
                }
            val ready = preview(filled, owner)
            assertEquals(0, ready["error"].asInt(), ready.toString())
            assertEquals(5, ready["add"].asInt())
            val applied = call(post("$base/apply"), owner, mapOf("rows" to ready["rows"]), 200)
            assertTrue(applied["applied"].asBoolean(), applied.toString())
            assertEquals(1, count("floors"))
            assertEquals(1, count("room_types"))
            assertEquals(3, count("rooms"))
            assertEquals(1, count("room_type_rates"))
        }

        @Test fun `the file read holds only the sheets the plan allows and refuses rows of the others`() {
            withoutServicesAndStock()
            val read = readFile(preview(gaps, owner), owner)
            assertEquals(200, read.status)
            assertEquals(listOf("Hướng dẫn", "Tầng", "Hạng phòng", "Phòng"), sheetNames(read.contentAsByteArray))
            val item =
                mapOf("rows" to listOf(mapOf("sheet" to "ITEMS", "number" to 2, "cells" to mapOf("ITEM_NAME" to "Bia"))))
            val refused = call(post("$base/read-file"), owner, item, 403)
            assertEquals("DATA_IMPORT_SHEET_NOT_ALLOWED", refused["code"].asText())
            assertEquals("ITEMS", refused["params"]["sheet"].asText())
        }

        @Test fun `the file read follows the same access as the import`() {
            val rows = mapOf("rows" to listOf(mapOf("sheet" to "FLOORS", "number" to 2, "cells" to mapOf("FLOOR_CODE" to "T1"))))
            call(post("$base/read-file"), null, rows, 401)
            assertEquals(
                403,
                raw(post("$base/read-file").contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(rows)), viewer).status,
            )
            call(post("$base/read-file"), otherOwner, rows, 404)
            call(post("$base/read-file"), owner, mapOf("rows" to emptyList<Any>()), 400)
            jdbc.update("update accommodations set pms_profile_id='EXTERNAL' where id='hotel-a'")
            assertEquals("DATA_IMPORT_PMS_MODE_EXTERNAL", call(post("$base/read-file"), owner, rows, 409)["code"].asText())
        }

        @Test fun `a file that is not a spreadsheet or has no file is refused with its code`() {
            assertEquals("DATA_IMPORT_FILE_UNREADABLE", preview("not a workbook".toByteArray(), owner, expected = 400)["code"].asText())
            val none = raw(multipart("$base/preview").param("source", "TEMPLATE"), owner)
            assertEquals(400, none.status)
            assertEquals("DATA_IMPORT_FILE_REQUIRED", json.readTree(none.contentAsString)["code"].asText())
        }

        @Test fun `a refused row inside the transaction is undone on its own, including a database error, and the rest goes on`() {
            val kept =
                work.dryRun { isolation ->
                    jdbc.update(
                        "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values ('f1','hotel-a','F1','one',now(),now())",
                    )
                    assertThrows(DataImportFailure::class.java) {
                        isolation.attempt {
                            jdbc.update(
                                "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values ('f2','hotel-a','F2','two',now(),now())",
                            )
                            throw DataImportFailure("X", DataImportFailureKind.INVALID_INPUT, "refused")
                        }
                    }
                    assertThrows(DataIntegrityViolationException::class.java) {
                        isolation.attempt {
                            jdbc.update(
                                "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values ('f3','hotel-a','F3','three',now(),now())",
                            )
                            jdbc.update(
                                "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values ('f1','hotel-a','F1','dup',now(),now())",
                            )
                        }
                    }
                    isolation.attempt {
                        jdbc.update(
                            "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values ('f4','hotel-a','F4','four',now(),now())",
                        )
                    }
                    jdbc.queryForList("select id from floors order by id", String::class.java)
                }
            assertEquals(listOf("f1", "f4"), kept)
            assertEquals(0, count("floors"))
        }

        @Test fun `commitIf keeps the work only when the result is accepted`() {
            work.commitIf({ false }) {
                jdbc.update(
                    "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values ('f1','hotel-a','F1','one',now(),now())",
                )
            }
            assertEquals(0, count("floors"))
            work.commitIf({ true }) {
                jdbc.update(
                    "insert into floors(id,accommodation_id,code,name,created_at,updated_at) values ('f1','hotel-a','F1','one',now(),now())",
                )
            }
            assertEquals(1, count("floors"))
        }

        private fun staff(
            id: String,
            permissions: List<String>,
        ) {
            jdbc.update(
                "insert into accommodation_staffs(id,accommodation_id,email,name,is_active,role_codes,permission_codes,created_at," +
                    "updated_at) values (?,'hotel-a',?,?,true,ARRAY[]::text[],ARRAY[]::text[],now(),now())",
                id,
                "$id@example.test",
                id,
            )
            jdbc.update(
                "insert into auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at," +
                    "updated_at) values (?,'hotel-a',?,now(),now())",
                id,
                LoginIdentityFixture.forStaff(jdbc, id, passwords.passwordHash("correct-password-123")),
            )
            jdbc.update(
                "insert into authorization_staff_access(staff_id,accommodation_id,revision,created_at," +
                    "updated_at) values (?,'hotel-a',0,now(),now())",
                id,
            )
            for (permission in permissions) {
                jdbc.update(
                    "insert into authorization_staff_permissions(staff_id,accommodation_id,permission_code) values (?,'hotel-a',?)",
                    id,
                    permission,
                )
            }
        }

        private fun raw(
            request: AbstractMockHttpServletRequestBuilder<*>,
            token: String?,
        ): MockHttpServletResponse {
            if (token != null) request.header("Authorization", "Bearer $token")
            return mvc.perform(request).andReturn().response
        }

        private fun call(
            request: AbstractMockHttpServletRequestBuilder<*>,
            token: String?,
            body: Any? = null,
            expected: Int = 200,
        ): JsonNode {
            if (body != null) request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body))
            val response = raw(request, token)
            assertEquals(expected, response.status, "$request: ${response.contentAsString}")
            val text = if (response.contentType?.startsWith("application/json") == false) "" else response.contentAsString
            return if (text.isBlank()) json.createObjectNode() else json.readTree(text)
        }

        private fun login(
            type: String,
            email: String,
            scope: String?,
        ): String {
            val credentials = mapOf("type" to type, "email" to email, "password" to "correct-password-123", "accommodationId" to scope)
            val challenge = call(post("/api/authentication/otp/request"), null, credentials)["challengeId"].asText()
            val signed = call(post("/api/authentication/otp/verify"), null, mapOf("challengeId" to challenge, "code" to mail.code(email)))
            val accessToken = signed["accessToken"].asText()
            startFixtureDuty(mvc, json, accessToken)
            return accessToken
        }
    }
