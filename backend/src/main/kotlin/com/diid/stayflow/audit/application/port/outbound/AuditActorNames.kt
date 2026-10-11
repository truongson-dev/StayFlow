package com.diid.stayflow.audit.application.port.outbound

fun interface AuditActorNames {
    fun name(
        accommodationId: String,
        actorType: String,
        actorId: String?,
    ): String?
}
