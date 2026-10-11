package com.diid.stayflow.shared.bootstrap.config

/** Validates a staging recreate with the same clock policy as application startup, without starting Spring. */
object StagingClockPreflight {
    @JvmStatic fun main(args: Array<String>) {
        check(System.getenv(DevelopmentClockGuard.DEPLOYMENT) == "staging") { "Clock preflight requires staging" }
        check(args.isEmpty()) { "Clock preflight takes no arguments" }
        DevelopmentClockGuard.clock(
            System.getenv(),
            pushEnabled = System.getenv("FCM_ENABLED") != "false",
            diflowEnabled = System.getenv("DIFLOW_ENABLED") != "false",
            guestWebPushEnabled = System.getenv("NOTIFICATION_GUEST_WEB_PUSH_ENABLED") != "false",
        )
    }
}
