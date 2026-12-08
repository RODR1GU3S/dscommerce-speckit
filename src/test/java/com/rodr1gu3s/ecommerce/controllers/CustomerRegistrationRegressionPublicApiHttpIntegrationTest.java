package com.rodr1gu3s.ecommerce.controllers;

import com.rodr1gu3s.ecommerce.config.CustomerRegistrationTestConfig.ApiHttpContext;

@ApiHttpContext
class CustomerRegistrationRegressionPublicApiHttpIntegrationTest extends CustomerRegistrationRegressionPublicScenarios {
    @Override protected String expectedContextPath() { return "/api"; }
}
