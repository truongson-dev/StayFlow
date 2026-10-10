package com.diid.stayflow.configuration.adapter.inbound.web

import com.diid.stayflow.configuration.adapter.inbound.web.mapper.ConfigurationWebMapper
import com.diid.stayflow.configuration.adapter.inbound.web.request.CreateConfigurationRequest
import com.diid.stayflow.configuration.adapter.inbound.web.request.DeleteConfigurationRequest
import com.diid.stayflow.configuration.adapter.inbound.web.request.UpdateConfigurationRequest
import com.diid.stayflow.configuration.adapter.inbound.web.response.ConfigurationCatalogResponse
import com.diid.stayflow.configuration.adapter.inbound.web.response.ConfigurationEntryResponse
import com.diid.stayflow.configuration.application.port.inbound.CreateConfigurationUseCase
import com.diid.stayflow.configuration.application.port.inbound.DeleteConfigurationUseCase
import com.diid.stayflow.configuration.application.port.inbound.ListConfigurationsUseCase
import com.diid.stayflow.configuration.application.port.inbound.ReadConfigurationCatalogUseCase
import com.diid.stayflow.configuration.application.port.inbound.ReadConfigurationUseCase
import com.diid.stayflow.configuration.application.port.inbound.UpdateConfigurationUseCase
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationIdentity
import com.diid.stayflow.configuration.application.query.ConfigurationQuery
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/configuration/accommodations/{accommodationId}")
class ConfigurationController(
    private val identity: ConfigurationIdentity,
    private val mapper: ConfigurationWebMapper,
    private val list: ListConfigurationsUseCase,
    private val read: ReadConfigurationUseCase,
    private val catalog: ReadConfigurationCatalogUseCase,
    private val create: CreateConfigurationUseCase,
    private val update: UpdateConfigurationUseCase,
    private val delete: DeleteConfigurationUseCase,
) {
    @GetMapping("/{collection}")
    fun list(
        @PathVariable accommodationId: String,
        @PathVariable collection: String,
    ): List<ConfigurationEntryResponse> =
        list.execute(ConfigurationQuery(identity.current(), accommodationId, mapper.kind(collection))).map(mapper::response)

    @GetMapping("/{collection}/catalog")
    fun catalog(
        @PathVariable accommodationId: String,
        @PathVariable collection: String,
    ): ConfigurationCatalogResponse =
        mapper.response(catalog.execute(ConfigurationQuery(identity.current(), accommodationId, mapper.kind(collection))))

    @GetMapping("/{collection}/{key}")
    fun read(
        @PathVariable accommodationId: String,
        @PathVariable collection: String,
        @PathVariable key: String,
    ): ConfigurationEntryResponse =
        mapper.response(read.execute(ConfigurationQuery(identity.current(), accommodationId, mapper.kind(collection), key)))

    @PostMapping("/{collection}")
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @PathVariable accommodationId: String,
        @PathVariable collection: String,
        @RequestBody request: CreateConfigurationRequest,
    ): ConfigurationEntryResponse = mapper.response(create.execute(mapper.create(identity.current(), accommodationId, collection, request)))

    @PutMapping("/{collection}/{key}")
    fun update(
        @PathVariable accommodationId: String,
        @PathVariable collection: String,
        @PathVariable key: String,
        @RequestBody request: UpdateConfigurationRequest,
    ): ConfigurationEntryResponse =
        mapper.response(update.execute(mapper.update(identity.current(), accommodationId, collection, key, request)))

    @DeleteMapping("/{collection}/{key}")
    fun delete(
        @PathVariable accommodationId: String,
        @PathVariable collection: String,
        @PathVariable key: String,
        @RequestBody request: DeleteConfigurationRequest,
    ): ConfigurationEntryResponse =
        mapper.response(delete.execute(mapper.delete(identity.current(), accommodationId, collection, key, request)))
}
