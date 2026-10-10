package com.diid.stayflow.configuration.application.result

/** Public failure contract for consumers; storage failures must never silently select defaults. */
class PmsPoliciesUnavailable(
    cause: Throwable,
) : RuntimeException("PMS policies are unavailable", cause)
