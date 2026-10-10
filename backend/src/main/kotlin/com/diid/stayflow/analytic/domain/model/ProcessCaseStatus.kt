package com.diid.stayflow.analytic.domain.model

import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire

/**
 * Where one case stands, read from its recorded events: an end event completed it, a `PI_ABORT` aborted it, and a case
 * with neither is running. [UNKNOWN] is a case of a definition that draws no end event, whose completion cannot be told.
 */
enum class ProcessCaseStatus {
    RUNNING,
    COMPLETED,
    ABORTED,
    UNKNOWN,
    ;

    /** An open case has not ended, so it is listed whatever its age. */
    val open: Boolean get() = this == RUNNING || this == UNKNOWN

    companion object {
        /** `ALL` (or no value) lists every status and is null. */
        fun parseFilter(value: String?): ProcessCaseStatus? {
            if (value.isNullOrBlank() || value == "ALL") return null
            val status = entries.firstOrNull { it.name == value }
            analyticRequire(status != null, AnalyticFailureKind.INVALID_INPUT, "Choose RUNNING, COMPLETED, ABORTED, UNKNOWN or ALL")
            return status
        }
    }
}
