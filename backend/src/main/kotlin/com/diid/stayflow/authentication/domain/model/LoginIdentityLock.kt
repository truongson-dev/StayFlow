package com.diid.stayflow.authentication.domain.model

/** A moved subject must abort the current operation; never acquire its new email lock late. */
enum class LoginIdentityLock { LOCKED, STATE_CHANGED }
