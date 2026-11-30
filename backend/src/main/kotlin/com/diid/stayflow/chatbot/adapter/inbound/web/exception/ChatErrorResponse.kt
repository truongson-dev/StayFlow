package com.diid.stayflow.chatbot.adapter.inbound.web.exception

import com.diid.stayflow.chatbot.application.result.ChatFailure

/** Public copy is allowlisted; never expose provider, SQL or exception text. */
data class ChatErrorResponse(
    val code: String,
    val status: Int,
    val message: String,
) {
    companion object {
        private val messages =
            mapOf(
                "CHAT_UNAUTHENTICATED" to "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
                "CHAT_INVALID_SCOPE" to "Không xác định được khách sạn đang sử dụng. Vui lòng chọn lại khách sạn.",
                "CHAT_INVALID_INPUT" to "Câu hỏi chưa hợp lệ hoặc quá dài. Vui lòng rút gọn rồi gửi lại.",
                "CHAT_INVALID_REQUEST_ID" to "Không xác định được lượt gửi. Vui lòng gửi lại câu hỏi.",
                "CHAT_SENSITIVE_INPUT" to
                    "Câu hỏi chứa thông tin xác thực hoặc nội dung không thể gửi an toàn. Vui lòng bỏ thông tin đó rồi gửi lại.",
                "CHAT_EMPTY_MODEL_RESPONSE" to "Dịch vụ AI chưa trả về câu trả lời. Bạn có thể thử lại.",
                "CHAT_INVALID_CONTEXT" to "Chưa xử lý được ngữ cảnh hội thoại. Vui lòng bắt đầu hội thoại mới.",
                "CHAT_REQUEST_IN_PROGRESS" to "Câu hỏi này vẫn đang được xử lý. Vui lòng chờ một lát.",
                "CHAT_CONVERSATION_BUSY" to "Hội thoại đang xử lý một câu hỏi khác. Vui lòng chờ hoàn tất.",
                "CHAT_REQUEST_FAILED" to "Lượt trả lời trước đã thất bại. Bạn có thể gửi lại câu hỏi.",
                "CHAT_REQUEST_IN_PROGRESS_OR_FAILED" to "Lượt trả lời trước chưa hoàn tất. Vui lòng kiểm tra lại hội thoại.",
                "CHAT_REQUEST_CONFLICT" to "Yêu cầu gửi lại không khớp câu hỏi ban đầu. Vui lòng gửi lại câu hỏi.",
                "CHAT_CONVERSATION_CHANGED" to "Hội thoại vừa được cập nhật ở nơi khác. Vui lòng tải lại hội thoại.",
                "CHAT_LEASE_EXPIRED" to "Lượt trả lời đã hết thời gian xử lý. Bạn có thể gửi lại câu hỏi.",
                "CHAT_CANCELLED" to "Bạn đã dừng câu trả lời này.",
                "CHAT_QUOTA_EXCEEDED" to "Hạn mức AI còn lại không đủ cho yêu cầu này.",
                "CHAT_RATE_LIMIT" to "Bạn gửi câu hỏi quá nhanh. Vui lòng chờ một phút rồi gửi tiếp.",
                "CHAT_UNSUPPORTED_FACT" to "Trợ lý chưa xác minh được số liệu trong câu trả lời nên chưa hiển thị kết quả.",
                "CHAT_TOOL_UNAVAILABLE" to "Chưa tra cứu được dữ liệu khách sạn. Vui lòng thử lại sau.",
                "CHAT_TOOL_LIMIT" to "Trợ lý chưa hoàn tất tra cứu trong giới hạn xử lý. Hãy thu hẹp câu hỏi.",
                "CHAT_MODEL_UNAVAILABLE" to "Dịch vụ AI tạm thời không phản hồi. Vui lòng thử lại sau.",
                "CHAT_GUARDRAIL_UNAVAILABLE" to "Chưa kiểm tra được yêu cầu an toàn. Vui lòng thử lại sau.",
                "CHAT_CONTEXT_LIMIT" to "Ngữ cảnh hội thoại quá dài. Vui lòng bắt đầu hội thoại mới.",
                "CHAT_UNAVAILABLE" to "Trợ lý tạm thời gặp lỗi xử lý. Vui lòng thử lại sau.",
                "CHAT_FORBIDDEN" to "Bạn không có quyền dùng trợ lý hoặc xem dữ liệu được yêu cầu.",
                "CHAT_TOOL_DENIED" to "Bạn không có quyền thực hiện tra cứu này.",
                "CHAT_NOT_FOUND" to "Hội thoại hoặc thông tin tham chiếu không còn khả dụng.",
                "CHAT_UNSAFE_OUTPUT" to "Trợ lý chưa tạo được câu trả lời đã xác minh. Kết quả chưa được hiển thị.",
                "CHAT_UNKNOWN_ALIAS" to "Trợ lý chưa tạo được câu trả lời đã xác minh. Kết quả chưa được hiển thị.",
                "CHAT_MISSING_REFERENCE" to "Trợ lý chưa tạo được câu trả lời đã xác minh. Kết quả chưa được hiển thị.",
                "CHAT_INVALID_REFERENCE" to "Trợ lý chưa tạo được câu trả lời đã xác minh. Kết quả chưa được hiển thị.",
                "CHAT_INVALID_OUTPUT" to "Trợ lý chưa tạo được câu trả lời đã xác minh. Kết quả chưa được hiển thị.",
                "CHAT_TOOL_ARGUMENTS" to "Trợ lý chưa tạo được câu trả lời đã xác minh. Kết quả chưa được hiển thị.",
                "CHAT_UNSAFE_CONTEXT" to "Trợ lý chưa tạo được câu trả lời đã xác minh. Kết quả chưa được hiển thị.",
            )

        fun from(failure: ChatFailure): ChatErrorResponse {
            val status = failure.status.takeIf { it in 400..599 } ?: 503
            val code =
                failure.code.takeIf { it in messages } ?: when (status) {
                    401 -> "CHAT_UNAUTHENTICATED"
                    403 -> "CHAT_FORBIDDEN"
                    404 -> "CHAT_NOT_FOUND"
                    429 -> "CHAT_RATE_LIMIT"
                    else -> "CHAT_UNAVAILABLE"
                }
            return ChatErrorResponse(code, status, messages.getValue(code))
        }
    }
}
