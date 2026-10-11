package com.diid.stayflow.analytic.domain.model

import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire

/** XES lifecycle transitions and the explicit non-mutating observation extension of the DiFlow contract. */
enum class ProcessLifecycle {
    SCHEDULE,
    ASSIGN,
    REASSIGN,
    START,
    SUSPEND,
    RESUME,
    COMPLETE,
    WITHDRAW,
    ATE_ABORT,
    PI_ABORT,
    OBSERVE,
    ;

    /** Only transitions that move a token onto or through a node carry incoming sequence flows. */
    val carriesIncomingFlows: Boolean get() = this == SCHEDULE || this == START || this == COMPLETE

    companion object {
        fun parse(value: String): ProcessLifecycle {
            val lifecycle = entries.firstOrNull { it.name == value }
            analyticRequire(lifecycle != null, AnalyticFailureKind.INVALID_INPUT, "Unknown process lifecycle")
            return lifecycle!!
        }
    }
}
