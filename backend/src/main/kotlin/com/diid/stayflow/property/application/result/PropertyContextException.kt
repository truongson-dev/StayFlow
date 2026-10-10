package com.diid.stayflow.property.application.result

/** Public failure contract for Property use cases called by another bounded context. */
class PropertyContextException(
    val code: String,
    val kind: String,
    override val message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)
