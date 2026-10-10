package com.diid.stayflow.support.application.port.outbound

/** Platform permission codes checked for Admin and Agency actors; Owner and Staff are governed by the hotel scope instead. */
enum class SupportCapability(
    val permission: String,
) {
    READ("admin.ticket.read"),
    REPLY("admin.ticket.reply"),
    STATUS("admin.ticket.status"),
    TRANSFER("admin.ticket.transfer"),
    TRIAL_READ("admin.trial.read"),
    TRIAL_CLAIM("admin.trial.claim"),
    TRIAL_STATUS("admin.trial.status"),
}

interface SupportAuthorization {
    fun require(
        actor: SupportActor,
        capability: SupportCapability,
    )
}
