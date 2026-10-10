package com.diid.stayflow.task.application.port.inbound

/** System capability projection for configuration; checks active staff/grants independently of live duty. */
fun interface HasHousekeepingInspectorUseCase {
    fun execute(accommodationId: String): Boolean
}
