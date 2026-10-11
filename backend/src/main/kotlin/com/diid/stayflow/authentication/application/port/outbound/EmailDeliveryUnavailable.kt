package com.diid.stayflow.authentication.application.port.outbound

/**
 * Reports an unavailable email channel or synchronous delivery failure without exposing the recipient or OTP.
 */
class EmailDeliveryUnavailable : RuntimeException()
