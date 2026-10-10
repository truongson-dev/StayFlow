package com.diid.stayflow.authentication.domain.exception

/** The email already has a login identity, so the person already signs in with a password of their own. */
class LoginEmailTakenException : RuntimeException("Login email is already taken")
