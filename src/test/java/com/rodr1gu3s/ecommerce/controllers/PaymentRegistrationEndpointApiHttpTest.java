package com.rodr1gu3s.ecommerce.controllers;

import com.rodr1gu3s.ecommerce.config.PaymentRegistrationTestConfig.ApiHttpContext;

@ApiHttpContext
class PaymentRegistrationEndpointApiHttpTest extends PaymentEndpointScenarios {
    @Override protected String expectedContextPath() { return "/api"; }
}
