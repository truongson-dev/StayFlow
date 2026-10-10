package com.diid.stayflow.configuration.domain.model

import com.diid.stayflow.configuration.domain.exception.invalid

/** Explicitly applied thresholds; an empty catalog means unconfigured, never an automatic baseline. */
data class ProcessMonitoringValue(
    val entries: List<ProcessMonitoringThreshold>,
    val revision: Int = 0,
) : BusinessPolicyValue {
    init {
        if (revision < 0) invalid("revision cannot be negative")
        if (entries.size > 1000) invalid("Too many process thresholds")
        if (entries.map { listOf(it.processId, it.processVersion, it.elementId, it.metricType) }.distinct().size != entries.size) {
            invalid("A process step metric may have only one threshold")
        }
    }

    override val policyKey get() = BusinessPolicyKey.PROCESS_MONITORING

    override fun fields(): Map<String, Any?> = linkedMapOf("entries" to entries.map { it.fields() }, "revision" to revision)

    companion object {
        val DEFAULT = ProcessMonitoringValue(emptyList())

        fun parse(fields: Map<String, Any?>): ProcessMonitoringValue {
            fields.keys.firstOrNull { it !in setOf("entries", "revision") }?.let {
                invalid(
                    "Unknown policy field",
                    params =
                        mapOf("field" to it),
                )
            }
            val rows = fields["entries"] as? List<*> ?: invalid("entries must be an array", params = mapOf("field" to "entries"))
            val revision =
                when (val value = fields["revision"]) {
                    is Int -> value.takeIf { it >= 0 }
                    is Long -> value.takeIf { it in 0..Int.MAX_VALUE.toLong() }?.toInt()
                    else -> null
                } ?: invalid("revision must be a nonnegative integer", params = mapOf("field" to "revision"))
            if (rows.size > 1000) invalid("Too many process thresholds")
            return ProcessMonitoringValue(
                rows.map { raw ->
                    val row = raw as? Map<*, *> ?: invalid("Each threshold must be an object", params = mapOf("field" to "entries"))
                    if (row.keys != setOf("processId", "processVersion", "elementId", "metricType", "thresholdSeconds")) {
                        invalid("Invalid process threshold fields")
                    }

                    fun text(key: String): String {
                        val value = row[key] as? String ?: invalid("$key must be text")
                        if (value.isBlank() || value != value.trim() || value.length > 500 || value.any(Char::isISOControl)) {
                            invalid("$key must be nonblank trimmed text of at most 500 characters")
                        }
                        return value
                    }

                    fun positiveInt(key: String): Int =
                        when (val value = row[key]) {
                            is Int -> {
                                value.takeIf { it > 0 } ?: invalid("$key must be positive")
                            }

                            is Long -> {
                                value.takeIf { it in 1..Int.MAX_VALUE.toLong() }?.toInt()
                                    ?: invalid("$key must be a positive integer")
                            }

                            else -> {
                                invalid("$key must be a positive integer")
                            }
                        }
                    ProcessMonitoringThreshold(
                        text("processId"),
                        positiveInt("processVersion"),
                        text("elementId"),
                        text("metricType"),
                        positiveInt("thresholdSeconds"),
                    )
                },
                revision,
            )
        }
    }
}

data class ProcessMonitoringThreshold(
    val processId: String,
    val processVersion: Int,
    val elementId: String,
    val metricType: String,
    val thresholdSeconds: Int,
) {
    init {
        if (processId.isBlank() || elementId.isBlank() || processVersion <= 0 || thresholdSeconds <= 0) invalid("Invalid process threshold")
        if (metricType !in setOf("WAITING", "PROCESSING")) invalid("Unknown process duration metric")
    }

    fun fields(): Map<String, Any?> =
        linkedMapOf(
            "processId" to processId,
            "processVersion" to processVersion,
            "elementId" to elementId,
            "metricType" to metricType,
            "thresholdSeconds" to thresholdSeconds,
        )
}
