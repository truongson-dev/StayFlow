package com.diid.stayflow.authentication.application.result

/** How to reach an Admin: the name and email the Admin account holds. */
data class AdminContactResult(
    val id: String,
    val name: String,
    val email: String,
)
