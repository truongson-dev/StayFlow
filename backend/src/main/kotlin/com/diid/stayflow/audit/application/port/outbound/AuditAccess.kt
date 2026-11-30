package com.diid.stayflow.audit.application.port.outbound

fun interface AuditAccess {
    fun requireRead(accommodationId: String)
}
