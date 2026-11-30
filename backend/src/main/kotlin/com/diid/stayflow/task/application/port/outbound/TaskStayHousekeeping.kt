package com.diid.stayflow.task.application.port.outbound

/** Joins the caller transaction; acquire the stay lock before locking a stayover task. */
fun interface TaskStayHousekeeping {
    fun requireWorkAllowed(
        accommodationId: String,
        reservationId: String,
        roomId: String,
    )
}
