package com.diid.stayflow.configuration.application.result

/** Public failure contract for consumers; storage failures must never silently select defaults. */
class TaskSlaConfigurationUnavailable(
    cause: Throwable,
) : RuntimeException("Task SLA configuration is unavailable", cause)
