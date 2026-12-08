package com.rodr1gu3s.ecommerce.controllers;

import com.rodr1gu3s.ecommerce.config.CustomerRegistrationTestConfig.ApiHttpContext;

@ApiHttpContext
class CustomerRegistrationPasswordApiHttpIntegrationTest extends CustomerRegistrationPasswordScenarios {
    @Override protected String expectedContextPath() { return "/api"; }
}
