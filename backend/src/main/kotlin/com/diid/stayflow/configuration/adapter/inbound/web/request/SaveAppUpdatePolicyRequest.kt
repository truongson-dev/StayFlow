package com.diid.stayflow.configuration.adapter.inbound.web.request

import com.fasterxml.jackson.databind.annotation.JsonDeserialize
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.Size

@JsonDeserialize(using = SaveAppUpdatePolicyRequestDeserializer::class)
data class SaveAppUpdatePolicyRequest(
    @field:Size(min = 5, max = 30) val version: String,
    @field:Size(min = 1, max = 100) val build: String,
    @field:Size(max = 500) val notes: String,
    val published: Boolean,
    @field:Min(0) val expectedRevision: Long,
)
