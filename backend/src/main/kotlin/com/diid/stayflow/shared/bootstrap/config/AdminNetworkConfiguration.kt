package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.authentication.adapter.inbound.web.security.AdminNetworkMarker
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.env.Environment

/** The one [AdminNetworkMarker] of the process, built from the deployment settings under [AdminNetworkGuard]'s rules. */
@Configuration(proxyBeanMethods = false)
class AdminNetworkConfiguration {
    @Bean fun adminNetworkMarker(environment: Environment): AdminNetworkMarker =
        AdminNetworkGuard.marker(
            System.getenv(),
            enforced = AdminNetworkGuard.enforced(environment.getProperty("authentication.admin-network.enforced", "true")),
            secret = environment.getProperty("authentication.admin-network.secret", ""),
        )
}
