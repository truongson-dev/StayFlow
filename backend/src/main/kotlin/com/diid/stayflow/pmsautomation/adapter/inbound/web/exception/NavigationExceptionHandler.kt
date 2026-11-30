package com.diid.stayflow.pmsautomation.adapter.inbound.web.exception

import com.diid.stayflow.pmsautomation.domain.exception.NavigationFailure
import com.diid.stayflow.pmsautomation.domain.exception.NavigationFailureKind
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice

data class NavigationErrorResponse(
    val code: String,
    val status: Int,
    val message: String,
    /** `reason` names the rule that refused the request when the code alone does not (a recipe run's drift). */
    val params: Map<String, String>? = null,
)

@Order(Ordered.LOWEST_PRECEDENCE - 1)
@RestControllerAdvice(basePackages = ["com.diid.stayflow.pmsautomation.adapter.inbound.web"])
class NavigationExceptionHandler {
    private fun status(kind: NavigationFailureKind) =
        when (kind) {
            NavigationFailureKind.INVALID -> 400
            NavigationFailureKind.UNAUTHENTICATED -> 401
            NavigationFailureKind.FORBIDDEN -> 403
            NavigationFailureKind.NOT_FOUND -> 404
            NavigationFailureKind.CONFLICT -> 409
            NavigationFailureKind.LIMIT -> 429
            NavigationFailureKind.UNAVAILABLE -> 503
        }

    @ExceptionHandler(NavigationFailure::class)
    fun failure(error: NavigationFailure): ResponseEntity<NavigationErrorResponse> =
        ResponseEntity
            .status(
                status(error.kind),
            ).body(
                NavigationErrorResponse(
                    error.code,
                    status(error.kind),
                    "Chưa hoàn tất điều hướng PMS. " +
                        "Vui lòng kiểm tra trạng thái phiên.",
                    error.reason?.let { mapOf("reason" to it) },
                ),
            )

    @ExceptionHandler(IllegalArgumentException::class)
    fun invalid(): ResponseEntity<NavigationErrorResponse> =
        ResponseEntity.badRequest().body(NavigationErrorResponse("NAVIGATION_INVALID_INPUT", 400, "Dữ liệu điều hướng PMS không hợp lệ."))
}
