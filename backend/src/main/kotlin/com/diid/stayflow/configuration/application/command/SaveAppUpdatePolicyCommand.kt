package com.diid.stayflow.configuration.application.command

/** Zero revision creates; each edit must carry the revision the administrator actually reviewed. */
data class SaveAppUpdatePolicyCommand(
    val actor: ConfigurationActor,
    val platform: String,
    val version: String,
    val build: String,
    val notes: String,
    val published: Boolean,
    val expectedRevision: Long,
)
