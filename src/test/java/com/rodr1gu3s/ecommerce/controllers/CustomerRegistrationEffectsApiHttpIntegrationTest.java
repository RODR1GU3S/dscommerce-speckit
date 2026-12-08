package com.rodr1gu3s.ecommerce.controllers;

import com.rodr1gu3s.ecommerce.config.CustomerRegistrationFailureInjectionConfig;
import com.rodr1gu3s.ecommerce.config.CustomerRegistrationObservationConfig;
import com.rodr1gu3s.ecommerce.config.CustomerRegistrationTestConfig.ApiHttpContext;
import org.springframework.context.annotation.Import;

@ApiHttpContext
@Import({CustomerRegistrationObservationConfig.class, CustomerRegistrationFailureInjectionConfig.class,
        CustomerRegistrationEffectsScenarios.EffectsDeliveryConfig.class})
class CustomerRegistrationEffectsApiHttpIntegrationTest extends CustomerRegistrationEffectsScenarios {
    @Override protected String expectedContextPath() { return "/api"; }
}
