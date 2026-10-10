package com.diid.stayflow.authentication.application.result

class AccountProvisioningException(
    val code: String,
) : RuntimeException(code)
