package com.diid.stayflow.support.domain.model

/** Why a platform user closed a trial request without completing it. An invalid or spam request mails nobody. */
enum class TrialRequestCancelReason(
    val mailsVisitor: Boolean,
) {
    UNREACHABLE(true),
    NO_LONGER_NEEDED(true),
    INVALID(false),
    OTHER(true),
}
