package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.shared.infrastructure.openrouter.OpenRouterClient
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
@ConditionalOnExpression("\${stayflow.chatbot.enabled:false} or \${stayflow.pmsautomation.enabled:false}")
class OpenRouterConfiguration {
    @Bean fun openRouterClient(
        @Value("\${stayflow.openrouter.base-url}") baseUrl: String,
        @Value("\${stayflow.openrouter.api-key}") key: String,
        mapper: ObjectMapper,
    ) = OpenRouterClient(baseUrl, key, mapper)
}
