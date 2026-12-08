package com.rodr1gu3s.ecommerce.controllers;

import com.rodr1gu3s.ecommerce.config.PaymentRegistrationObservationConfig;
import com.rodr1gu3s.ecommerce.config.PaymentRegistrationTestConfig.ApiHttpContext;
import org.springframework.context.annotation.Import;

@ApiHttpContext
@Import(PaymentRegistrationObservationConfig.class)
class PaymentAuthorizationApiHttpIntegrationTest extends PaymentAuthorizationScenarios {
    @Override protected String expectedContextPath() { return "/api"; }
}
