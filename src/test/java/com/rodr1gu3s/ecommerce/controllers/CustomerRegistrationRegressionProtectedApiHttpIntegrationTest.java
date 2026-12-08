package com.rodr1gu3s.ecommerce.controllers;

import com.rodr1gu3s.ecommerce.config.CustomerRegistrationTestConfig.ApiHttpContext;

@ApiHttpContext
class CustomerRegistrationRegressionProtectedApiHttpIntegrationTest extends CustomerRegistrationRegressionProtectedScenarios {
    @Override protected String expectedContextPath() { return "/api"; }
}
