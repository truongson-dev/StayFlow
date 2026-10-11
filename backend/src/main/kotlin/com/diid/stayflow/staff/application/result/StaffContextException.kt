package com.diid.stayflow.staff.application.result

class StaffContextException(
    val code: String,
    val kind: String,
    override val message: String,
) : RuntimeException(message)
