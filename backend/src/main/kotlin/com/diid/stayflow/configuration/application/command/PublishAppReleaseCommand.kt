package com.diid.stayflow.configuration.application.command

/**
 * A release pipeline reports the build it shipped to this environment. [token] is the pipeline's publish credential,
 * not a user identity; [actionUrl] is where this environment installs that build from, null for the production store
 * listing of the platform.
 */
data class PublishAppReleaseCommand(
    val token: String?,
    val platform: String,
    val version: String,
    val build: String,
    val actionUrl: String?,
)
