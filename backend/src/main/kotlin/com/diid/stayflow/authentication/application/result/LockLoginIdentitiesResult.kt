package com.diid.stayflow.authentication.application.result

/** STATE_CHANGED requires the caller to abort its transaction and reload before retrying. */
enum class LockLoginIdentitiesResult {
    LOCKED,
    STATE_CHANGED,
}
