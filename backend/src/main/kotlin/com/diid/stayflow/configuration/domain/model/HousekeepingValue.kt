package com.diid.stayflow.configuration.domain.model

import com.diid.stayflow.configuration.domain.exception.invalid
import java.time.LocalTime
import java.time.format.DateTimeFormatter

/** Stayover scheduling and post-clean inspection are independent of the pre-checkout inspection policy. */
data class HousekeepingValue(
    val scheduled: Boolean,
    val intervalDays: Int,
    val serviceAt: LocalTime,
    val inspectionRequired: Boolean,
) : BusinessPolicyValue {
    init {
        if (intervalDays !in 1..30) invalid("intervalDays must be between 1 and 30", params = mapOf("field" to "intervalDays"))
        if (serviceAt.second != 0 || serviceAt.nano != 0) {
            invalid("serviceAt must be a whole minute", params = mapOf("field" to "serviceAt"))
        }
    }

    override val policyKey get() = BusinessPolicyKey.TASK_HOUSEKEEPING

    override fun fields(): Map<String, Any?> =
        linkedMapOf(
            "scheduled" to scheduled,
            "intervalDays" to intervalDays,
            "serviceAt" to serviceAt.format(DateTimeFormatter.ofPattern("HH:mm")),
            "inspectionRequired" to inspectionRequired,
        )

    companion object {
        val DEFAULT = HousekeepingValue(false, 1, LocalTime.of(10, 0), false)
    }
}
