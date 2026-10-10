package com.diid.stayflow.subscription.domain.exception

enum class SubscriptionFailureKind { INVALID_INPUT, UNAUTHENTICATED, FORBIDDEN, NOT_FOUND, CONFLICT }

class SubscriptionFailure(
    val code: String,
    val kind: SubscriptionFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)

fun invalid(message: String): Nothing =
    throw SubscriptionFailure("SUBSCRIPTION_INVALID_INPUT", SubscriptionFailureKind.INVALID_INPUT, message)

fun conflict(
    code: String,
    message: String,
): Nothing = throw SubscriptionFailure(code, SubscriptionFailureKind.CONFLICT, message)

fun forbidden(): Nothing =
    throw SubscriptionFailure("SUBSCRIPTION_FORBIDDEN", SubscriptionFailureKind.FORBIDDEN, "Operation is not permitted")

fun missing(): Nothing =
    throw SubscriptionFailure("SUBSCRIPTION_NOT_FOUND", SubscriptionFailureKind.NOT_FOUND, "Subscription resource not found")
