package com.diid.stayflow.chatbot.adapter.inbound.web.exception

import com.diid.stayflow.chatbot.application.result.ChatFailure
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice

@Order(Ordered.LOWEST_PRECEDENCE - 1)
@RestControllerAdvice(basePackages = ["com.diid.stayflow.chatbot.adapter.inbound.web"])
class ChatExceptionHandler {
    @ExceptionHandler(ChatFailure::class)
    fun failure(error: ChatFailure): ResponseEntity<ChatErrorResponse> {
        val response = ChatErrorResponse.from(error)
        return ResponseEntity.status(response.status).body(response)
    }
}
