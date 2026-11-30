package com.diid.stayflow.authorization.application.result

class StaffAccessContextException(
    val code: String,
    val kind: String,
) : RuntimeException(code)
