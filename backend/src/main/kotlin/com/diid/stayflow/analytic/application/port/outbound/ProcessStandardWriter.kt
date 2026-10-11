package com.diid.stayflow.analytic.application.port.outbound

import com.diid.stayflow.analytic.application.command.UpdateProcessStandardCommand

/** DiFlow owns the standards; StayFlow is its only writer. Failures surface as `AnalyticFailure`. */
fun interface ProcessStandardWriter {
    fun write(
        command: UpdateProcessStandardCommand,
        actorId: String,
    )
}
