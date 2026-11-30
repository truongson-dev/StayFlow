package com.diid.stayflow.analytic.application.port.outbound

/** Drops whatever was remembered of a process's time standards, so the next read asks DiFlow again. */
fun interface ProcessStandardsEviction {
    fun evict(
        accommodationId: String,
        processId: String,
    )
}
