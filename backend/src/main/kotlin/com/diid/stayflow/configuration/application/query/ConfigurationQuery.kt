package com.diid.stayflow.configuration.application.query
import com.diid.stayflow.configuration.application.command.ConfigurationActor
import com.diid.stayflow.configuration.domain.model.ConfigurationKind

data class ConfigurationQuery(
    val actor: ConfigurationActor,
    val accommodationId: String,
    val kind: ConfigurationKind,
    val key: String? = null,
)
