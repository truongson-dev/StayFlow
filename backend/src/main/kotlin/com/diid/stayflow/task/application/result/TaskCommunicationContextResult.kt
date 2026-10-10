package com.diid.stayflow.task.application.result

data class TaskCommunicationContextResult(
    val id: String,
    val accommodationId: String,
    val reservationId: String?,
    val ownerStaffId: String?,
    val status: String,
    val readOnly: Boolean,
)
