package com.diid.stayflow.shared.bootstrap.config

import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.env.Environment
import java.time.Clock

/**
 * The application's single [Clock]: every use case, scheduled job and stored timestamp reads it.
 *
 * It is the system UTC clock everywhere except a development or staging instance replaying history, which may start the
 * process at an earlier application time (see [DevelopmentClockGuard]). The bean keeps its original name.
 */
@Configuration(proxyBeanMethods = false)
class ApplicationClockConfiguration {
    @Bean fun identityClock(environment: Environment): Clock =
        DevelopmentClockGuard.clock(
            System.getenv(),
            pushEnabled = environment.getProperty("notification.push.enabled", Boolean::class.java, false),
            guestWebPushEnabled = environment.getProperty("notification.guest-web-push.enabled", Boolean::class.java, false),
            diflowEnabled = environment.getProperty("analytic.diflow.enabled", Boolean::class.java, false),
        )
}
