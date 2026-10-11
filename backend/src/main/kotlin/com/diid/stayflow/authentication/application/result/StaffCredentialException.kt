package com.diid.stayflow.authentication.application.result

class StaffCredentialException(
    val code: String,
    message: String,
) : RuntimeException(message)
