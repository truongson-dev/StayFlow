package com.diid.stayflow.notification.adapter.outbound.push

import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.model.PushDevice
import com.diid.stayflow.shared.bootstrap.config.LocalizationConfiguration
import com.fasterxml.jackson.databind.ObjectMapper
import com.google.api.client.json.gson.GsonFactory
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class LocalizedPushTextTest {
    private val now = Instant.parse("2026-09-08T00:00:00Z")
    private val text = LocalizedPushText(LocalizationConfiguration().messageSource())

    @Test fun `task pushes use the device language title and keep the task content as-is`() {
        val expected =
            mapOf(
                "TASK_AVAILABLE" to listOf("Task available", "Có công việc mới", "새 업무"),
                "TASK_REMINDER" to listOf("Task available", "Có công việc mới", "새 업무"),
                "TASK_ESCALATED" to listOf("Task requires assignment", "Công việc cần phân công", "배정이 필요한 업무"),
                "TASK_ASSIGNED" to listOf("Task assigned", "Bạn được giao công việc", "업무가 배정되었습니다"),
                "TASK_RELEASED" to listOf("Task returned", "Công việc được trả về", "업무가 반환되었습니다"),
                "TASK_COMPLETED" to listOf("Task completed", "Công việc đã hoàn tất", "업무가 완료되었습니다"),
                "TASK_GUEST_MESSAGE" to
                    listOf(
                        "Guest message on an unassigned request",
                        "Khách nhắn về yêu cầu chưa có người nhận",
                        "담당자가 없는 요청에 고객 메시지가 왔습니다",
                    ),
            )
        for ((kind, titles) in expected) {
            val intent = notification(kind, mapOf("content" to "Phòng 101 cần khăn"))
            for ((language, title) in listOf("en", "vi", "ko").zip(titles)) {
                assertEquals(PushText(title, "Phòng 101 cần khăn"), text.render(intent, language), "$kind/$language")
            }
        }
    }

    @Test fun `a plan reminder names the hotel and its local lock time per language`() {
        val intent = notification("SUBSCRIPTION_EXPIRING", mapOf("propertyName" to "Sông Hàn", "expiresAtLocal" to "10:00 01/01/2027"))
        assertEquals(
            PushText(
                "Gói StayFlow sắp hết hạn",
                "Sông Hàn: gói hết hạn lúc 10:00 01/01/2027. Vào Chọn gói để gửi yêu cầu gia hạn qua Agency.",
            ),
            text.render(intent, "vi"),
        )
        assertEquals(
            PushText(
                "StayFlow plan expires soon",
                "Sông Hàn: the plan expires at 10:00 01/01/2027. Choose a plan to request renewal through your Agency.",
            ),
            text.render(intent, "en"),
        )
        assertEquals("StayFlow 요금제가 곧 만료됩니다", text.render(intent, "ko").title)
    }

    @Test fun `a payable reminder names the supplier, the balance and the due day per stage and language`() {
        val params = mapOf("partyName" to "Sông Hàn Foods", "remaining" to 1250000L, "dueDate" to "2026-11-09")
        val soon = notification("DEBT_DUE", params + ("stage" to "DUE_SOON"))
        val overdue = notification("DEBT_DUE", params + ("stage" to "OVERDUE"))
        assertEquals(
            PushText("Công nợ sắp đến hạn trả", "Sông Hàn Foods: còn 1.250.000 đ, hạn trả 09/11/2026"),
            text.render(soon, "vi"),
        )
        assertEquals(
            PushText("Công nợ quá hạn trả", "Sông Hàn Foods: còn 1.250.000 đ, đã quá hạn trả 09/11/2026"),
            text.render(overdue, "vi"),
        )
        assertEquals(
            PushText("A payable is due soon", "Sông Hàn Foods: 1,250,000 VND left, due 09/11/2026"),
            text.render(soon, "en"),
        )
        assertEquals("A payable is overdue", text.render(overdue, "en").title)
        assertEquals("미지급금 지급 기한이 지났습니다", text.render(overdue, "ko").title)
        // Without the details a reminder falls back to the stored text rather than a half-filled sentence.
        assertEquals("Body", text.render(notification("DEBT_DUE", mapOf("stage" to "OVERDUE")), "en").body)
    }

    @Test fun `a task with a room leads its content with the room number per language`() {
        val intent = notification("TASK_AVAILABLE", mapOf("content" to "Dọn phòng sau khi khách trả phòng.", "roomCode" to "107"))
        assertEquals(PushText("Có công việc mới", "P.107 · Dọn phòng sau khi khách trả phòng."), text.render(intent, "vi"))
        assertEquals(PushText("Task available", "Room 107 · Dọn phòng sau khi khách trả phòng."), text.render(intent, "en"))
        assertEquals(PushText("새 업무", "107호 · Dọn phòng sau khi khách trả phòng."), text.render(intent, "ko"))
        val blank = notification("TASK_ASSIGNED", mapOf("content" to "Towels", "roomCode" to " "))
        assertEquals(PushText("Task assigned", "Towels"), text.render(blank, "en"))
    }

    @Test fun `channel pushes localize sender fallbacks and attachment summaries`() {
        val guestText = notification("CHANNEL_MESSAGE", mapOf("senderKind" to "GUEST", "text" to "Xin chào"))
        assertEquals(PushText("Guest", "Xin chào"), text.render(guestText, "en"))
        assertEquals(PushText("Khách", "Xin chào"), text.render(guestText, "vi"))
        assertEquals(PushText("게스트", "Xin chào"), text.render(guestText, "ko"))
        val named = notification("CHANNEL_MESSAGE", mapOf("senderKind" to "STAFF", "senderName" to "Lan", "attachmentCount" to 3))
        assertEquals(PushText("Lan", "Sent 3 attachments"), text.render(named, "en"))
        assertEquals(PushText("Lan", "Đã gửi 3 tệp đính kèm"), text.render(named, "vi"))
        assertEquals(PushText("Lan", "첨부 파일 3개를 보냈습니다"), text.render(named, "ko"))
        val staff = mapOf("senderKind" to "STAFF", "attachmentCount" to 1)
        assertEquals(
            PushText("Staff", "Sent an image"),
            text.render(notification("CHANNEL_MESSAGE", staff + ("attachmentKind" to "IMAGE")), "en"),
        )
        assertEquals(
            PushText("Nhân viên", "Đã gửi một video"),
            text.render(
                notification(
                    "CHANNEL_MESSAGE",
                    staff + ("attachmentKind" to "VIDEO"),
                ),
                "vi",
            ),
        )
        assertEquals(
            PushText("직원", "첨부 파일을 보냈습니다"),
            text.render(notification("CHANNEL_MESSAGE", staff + ("attachmentKind" to "FILE")), "ko"),
        )
    }

    @Test fun `bottleneck push pluralizes the slow step count per language`() {
        fun render(
            count: Int,
            language: String,
        ) = text.render(
            notification("PROCESS_BOTTLENECK", mapOf("processName" to "Checkout", "attentionCount" to count, "status" to "open")),
            language,
        )
        assertEquals(PushText("Process bottleneck", "Checkout: 1 slow step"), render(1, "en"))
        assertEquals(PushText("Process bottleneck", "Checkout: 4 slow steps"), render(4, "en"))
        assertEquals(PushText("Process bottleneck", "Checkout: 1,200 slow steps"), render(1200, "en"))
        assertEquals(PushText("Điểm nghẽn quy trình", "Checkout: 4 bước chậm"), render(4, "vi"))
        assertEquals(PushText("프로세스 병목", "Checkout: 느린 단계 4개"), render(4, "ko"))
    }

    @Test fun `a guest checkout request names the booking and its rooms per language`() {
        val intent = notification("CHECKOUT_REQUESTED", mapOf("bookingId" to "b-1", "bookingCode" to "BK-0007", "roomCodes" to "101, 102"))
        assertEquals(PushText("Khách yêu cầu trả phòng", "Đặt phòng BK-0007 · phòng 101, 102"), text.render(intent, "vi"))
        assertEquals(PushText("Guest requested checkout", "Booking BK-0007 · room 101, 102"), text.render(intent, "en"))
        assertEquals(PushText("고객 체크아웃 요청", "예약 BK-0007 · 객실 101, 102"), text.render(intent, "ko"))
        assertEquals(
            PushText("Guest requested checkout", "Body"),
            text.render(notification("CHECKOUT_REQUESTED", mapOf("bookingId" to "b-1")), "en"),
        )
    }

    @Test fun `a shift-ending warning counts the tasks still held per language`() {
        fun render(
            count: Int,
            language: String,
        ) = text.render(
            notification("WORK_SHIFT_ENDING", mapOf("expectedEndAt" to "2026-09-08T08:00:00Z", "heldTaskCount" to count)),
            language,
        )
        assertEquals(PushText("Ca làm sắp kết thúc", "Bạn còn 2 việc chưa xong. Trả việc hoặc tăng ca."), render(2, "vi"))
        assertEquals(PushText("Your shift is ending soon", "1 unfinished task. Return them or extend your shift."), render(1, "en"))
        assertEquals(PushText("Your shift is ending soon", "3 unfinished tasks. Return them or extend your shift."), render(3, "en"))
        assertEquals(PushText("근무가 곧 종료됩니다", "끝내지 못한 업무 2개가 있습니다. 업무를 반환하거나 근무를 연장하세요."), render(2, "ko"))
        assertEquals(
            PushText("Your shift is ending soon", "Body"),
            text.render(notification("WORK_SHIFT_ENDING", mapOf("expectedEndAt" to "2026-09-08T08:00:00Z")), "en"),
        )
    }

    @Test fun `a guest QR hand-over names the room per language and keeps the guest name off the lock screen`() {
        val intent =
            notification(
                "GUEST_QR_READY",
                mapOf("reservationId" to "r-1", "bookingId" to "b-1", "roomCode" to "101", "guestName" to "Nguyễn Văn A"),
            )
        assertEquals(PushText("Mã QR cho khách đã sẵn sàng", "Phòng 101 · mở ứng dụng để đưa mã QR cho khách"), text.render(intent, "vi"))
        assertEquals(PushText("Guest QR is ready", "Room 101 · open the app to hand the QR to the guest"), text.render(intent, "en"))
        assertEquals(PushText("고객 QR이 준비되었습니다", "객실 101 · 앱을 열어 고객에게 QR을 전달하세요"), text.render(intent, "ko"))
        listOf("vi", "en", "ko").forEach { language ->
            val rendered = text.render(intent, language)
            assertFalse("Nguyễn" in rendered.title + rendered.body)
        }
        assertEquals(
            PushText("Guest QR is ready", "Body"),
            text.render(notification("GUEST_QR_READY", mapOf("reservationId" to "r-1")), "en"),
        )
    }

    @Test fun `rows without usable params keep their stored title and body`() {
        assertEquals(PushText("Stored", "Body"), text.render(notification("TASK_AVAILABLE", emptyMap()), "ko"))
        assertEquals(PushText("Task available", "Body"), text.render(notification("TASK_AVAILABLE", mapOf("other" to 1)), "en"))
        assertEquals(
            PushText("Process bottleneck", "Body"),
            text.render(notification("PROCESS_BOTTLENECK", mapOf("status" to "open")), "en"),
        )
        assertEquals(PushText("Stored", "Body"), text.render(notification("CHANNEL_MESSAGE", mapOf("senderKind" to "BOT")), "en"))
    }

    @Test fun `FCM uses the device language and adds params to data only within the payload budget`() {
        val transport = FirebaseAndroidPushTransport(false, "", Clock.fixed(now, ZoneOffset.UTC), text = text)
        val korean = PushDevice.register("device", "hotel", "staff", "android", "fake-registration-token", now, "ko")
        val intent = notification("TASK_ASSIGNED", mapOf("content" to "Room 101"))
        val payload = payload(transport, intent, korean)
        assertEquals("업무가 배정되었습니다", payload["notification"]["title"].asText())
        assertEquals("Room 101", payload["notification"]["body"].asText())
        assertEquals("TASK_ASSIGNED", payload["data"]["kind"].asText())
        assertEquals(mapOf("content" to "Room 101"), ObjectMapper().readValue(payload["data"]["params"].asText(), Map::class.java))
        val oversized = notification("TASK_ASSIGNED", mapOf("content" to "x".repeat(1600)))
        val trimmed = payload(transport, oversized, korean)
        assertFalse(trimmed["data"].has("params"))
        assertEquals("TASK_ASSIGNED", trimmed["data"]["kind"].asText())
        val untranslated = payload(FirebaseAndroidPushTransport(false, "", Clock.fixed(now, ZoneOffset.UTC)), intent, korean)
        assertEquals("Stored", untranslated["notification"]["title"].asText())
    }

    private fun payload(
        transport: FirebaseAndroidPushTransport,
        intent: Notification,
        device: PushDevice,
    ) = ObjectMapper().readTree(GsonFactory.getDefaultInstance().toString(transport.message(intent, device)))

    private fun notification(
        kind: String,
        params: Map<String, Any>,
    ) = Notification.enqueue(
        "n",
        "hotel",
        if (kind in
            setOf(
                "CHANNEL_MESSAGE",
                "PROCESS_BOTTLENECK",
                "CHECKOUT_REQUESTED",
                "WORK_SHIFT_ENDING",
                "GUEST_QR_READY",
                "SUBSCRIPTION_EXPIRING",
                "DEBT_DUE",
            )
        ) {
            null
        } else {
            "task"
        },
        "staff",
        "event",
        kind,
        "Stored",
        "Body",
        now.plusSeconds(600),
        now,
        channelId = if (kind == "CHANNEL_MESSAGE") "channel" else null,
        messageId = if (kind == "CHANNEL_MESSAGE") "message" else null,
        processId = if (kind == "PROCESS_BOTTLENECK") "process" else null,
        audience = if (kind in Notification.OWNER_KINDS) NotificationAudience.OWNER else NotificationAudience.STAFF,
        params = params,
    )
}
