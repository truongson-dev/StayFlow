package com.diid.stayflow.chatbot.adapter.outbound.crosscontext

/**
 * The words the Console shows for status codes, so an answer reads like the screen next to it instead of repeating a
 * raw code. Filters still take the code; an unknown code is passed through unchanged rather than guessed.
 */
internal object ChatStatusLabels {
    val room =
        mapOf("READY" to "Sẵn sàng", "OCCUPIED" to "Đang có khách", "DIRTY" to "Cần dọn dẹp", "MAINTENANCE" to "Bảo trì")
    val booking =
        mapOf(
            "HOLD" to "Giữ chỗ",
            "CONFIRMED" to "Đã xác nhận",
            "CHECKED_IN" to "Đang ở",
            "CHECKED_OUT" to "Đã trả phòng",
            "CANCELLED" to "Đã hủy",
            "NO_SHOW" to "Không đến",
        )
    val stay =
        mapOf(
            "PENDING" to "Chờ nhận phòng",
            "IN_HOUSE" to "Đang ở",
            "CHECKED_OUT" to "Đã trả phòng",
            "CANCELLED" to "Đã hủy",
            "NO_SHOW" to "Không đến",
        )
    val task =
        mapOf(
            "broadcasted" to "Chờ nhận",
            "claimed" to "Đang xử lý",
            "escalated_to_reception" to "Cần điều phối",
            "force_assigned" to "Đã phân công",
            "completed" to "Đã hoàn thành",
            "cancelled_by_guest" to "Khách đã hủy",
            "cancelled_by_reception" to "Lễ tân đã hủy",
        )
    val attention =
        mapOf(
            "HOUSEKEEPING_OPEN" to "Việc buồng phòng đang mở",
            "MAINTENANCE_OPEN" to "Việc bảo trì đang mở",
            "DEBTS_UNSETTLED" to "Công nợ chưa tất toán",
            "STOCK_LOW" to "Mặt hàng sắp hết",
        )
    val einvoice =
        mapOf(
            "DRAFT" to "Nháp",
            "EXPORTED" to "Đã xuất file",
            "REVIEWED" to "Đã xem trước",
            "ISSUING" to "Đang phát hành",
            "AWAITING_SIGNATURE" to "Chờ ký số",
            "PROCESSING" to "MISA đang xử lý",
            "ISSUED" to "Đã phát hành",
            "FAILED" to "Phát hành lỗi",
            "CANCELLED" to "Đã hủy",
        )
    val debt = mapOf("OPEN" to "Chưa thanh toán", "PARTIAL" to "Thanh toán một phần", "SETTLED" to "Đã tất toán", "VOID" to "Đã hủy")

    fun of(
        labels: Map<String, String>,
        code: String,
    ) = labels[code] ?: code

    /** `READY=Sẵn sàng, ...` for a tool description, so the model can map the user's words to a filter code. */
    fun codes(labels: Map<String, String>) = labels.entries.joinToString(", ") { "${it.key}=${it.value}" }
}
