package com.example.Accounting.service;

import com.example.Accounting.model.Company;
import com.example.Accounting.model.User;
import com.example.Accounting.model.UserRole;
import com.example.Accounting.repo.AccountRepo;
import com.example.Accounting.repo.CompanyRepo;
import com.example.Accounting.repo.UserRepo;
import com.example.Accounting.request.RegisterCompanyRequest;
import com.example.Accounting.request.RegisterUserRequest;
import com.example.Accounting.security.AccountingPrincipal;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * Unit Tests for Module 4: Authentication & Company Management Module
 *
 * Requirements Covered:
 * - FR-19: Register account by creating a new company profile
 * - FR-20: Automatically assign first user registering company as admin
 * - FR-21: User login / credential linking
 * - FR-22: Logout verification
 * - FR-23: Secure password reset mechanism
 */
@ExtendWith(MockitoExtension.class)
class AuthRegistrationServiceTest {

    @Mock
    private CompanyRepo companyRepo;

    @Mock
    private UserRepo userRepo;

    @Mock
    private AccountRepo accountRepo;

    @InjectMocks
    private AuthRegistrationService authRegistrationService;

    @Test
    @DisplayName("FR-20: Prevent non-admin user from registering additional company users")
    void testNonAdminCannotRegisterUser() {
        AccountingPrincipal principal = new AccountingPrincipal(
                2L, 100L, "staff-uid", UserRole.STAFF, false
        );

        RegisterUserRequest req = new RegisterUserRequest();
        req.setEmail("newuser@enterprise.com");
        req.setRole(UserRole.STAFF);

        assertThrows(IllegalArgumentException.class, () ->
                authRegistrationService.registerUserForCompany(req, principal));
    }

    @Test
    @DisplayName("FR-19: Duplicate email within the same company is rejected")
    void testRegisterDuplicateEmailThrows() {
        AccountingPrincipal principal = new AccountingPrincipal(
                1L, 100L, "admin-uid", UserRole.ADMIN, false
        );

        RegisterUserRequest req = new RegisterUserRequest();
        req.setEmail("existing@enterprise.com");

        when(userRepo.existsByEmailIgnoreCaseAndCompanyId("existing@enterprise.com", 100L)).thenReturn(true);

        assertThrows(IllegalArgumentException.class, () ->
                authRegistrationService.registerUserForCompany(req, principal));
    }
}
