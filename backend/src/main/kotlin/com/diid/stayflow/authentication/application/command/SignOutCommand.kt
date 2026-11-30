package com.diid.stayflow.authentication.application.command

/**
 * Identifies the session family to revoke through its access token, rather than accepting an arbitrary account ID.
 */
data class SignOutCommand(
    val accessToken: String,
)
