package com.rodr1gu3s.ecommerce.controllers;

import com.rodr1gu3s.ecommerce.config.CustomerRegistrationFailureInjectionConfig;
import com.rodr1gu3s.ecommerce.config.CustomerRegistrationObservationConfig;
import com.rodr1gu3s.ecommerce.config.CustomerRegistrationTestConfig.ApiHttpContext;
import org.springframework.context.annotation.Import;

@ApiHttpContext
@Import({CustomerRegistrationObservationConfig.class, CustomerRegistrationFailureInjectionConfig.class,
        CustomerRegistrationOperationalScenarios.CommitFaultConfig.class})
class CustomerRegistrationOperationalApiHttpIntegrationTest extends CustomerRegistrationOperationalScenarios {
    @Override protected String expectedContextPath() { return "/api"; }
}
