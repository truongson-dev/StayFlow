package com.diid.stayflow.configuration.adapter.inbound.web.request

import com.fasterxml.jackson.databind.annotation.JsonDeserialize
import jakarta.validation.constraints.Size

/**
 * What a release pipeline shipped to this environment. [url] is where this environment installs it from; absent means
 * the production store listing of the platform.
 */
@JsonDeserialize(using = PublishAppReleaseRequestDeserializer::class)
data class PublishAppReleaseRequest(
    @field:Size(min = 5, max = 30) val version: String,
    @field:Size(min = 1, max = 100) val build: String,
    @field:Size(min = 1, max = 500) val url: String?,
)
