package com.rodr1gu3s.ecommerce.controllers;

import com.rodr1gu3s.ecommerce.config.PaymentFailureInjectionTestConfig;
import com.rodr1gu3s.ecommerce.config.PaymentRegistrationTestConfig.ApiHttpContext;
import org.springframework.context.annotation.Import;

/** Executes the same T024 assertions and parameter matrices under the real /api servlet context. */
@ApiHttpContext
@Import({PaymentFailureInjectionTestConfig.class, PaymentRollbackScenarios.FailureStagesConfig.class})
class PaymentRollbackApiHttpIntegrationTest extends PaymentRollbackScenarios {
    @Override protected String expectedContextPath() { return "/api"; }
}
