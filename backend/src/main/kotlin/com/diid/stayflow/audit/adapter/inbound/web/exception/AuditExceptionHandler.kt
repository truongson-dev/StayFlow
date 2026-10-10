package com.diid.stayflow.audit.adapter.inbound.web.exception

import com.diid.stayflow.audit.application.result.AuditFailure
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice

@Order(Ordered.LOWEST_PRECEDENCE - 1)
@RestControllerAdvice(basePackages = ["com.diid.stayflow.audit.adapter.inbound.web"])
class AuditExceptionHandler {
    @ExceptionHandler(
        org.springframework.web.method.annotation.MethodArgumentTypeMismatchException::class,
        org.springframework.web.bind.MissingServletRequestParameterException::class,
    )
    fun invalid(): ResponseEntity<Map<String, String>> =
        ResponseEntity.badRequest().body(mapOf("code" to "AUDIT_INVALID_INPUT", "message" to "Invalid audit query"))

    @ExceptionHandler(AuditFailure::class)
    fun failure(error: AuditFailure): ResponseEntity<Map<String, Any>> =
        ResponseEntity.status(error.status).body(
            buildMap {
                put("code", error.code)
                put("message", error.code)
                if (error.params.isNotEmpty()) put("params", error.params)
            },
        )
}
