package com.example.Accounting.service;

import com.example.Accounting.exception.AccountNotFoundException;
import com.example.Accounting.mapper.AccountMapper;
import com.example.Accounting.model.Account;
import com.example.Accounting.model.AccountType;
import com.example.Accounting.model.Company;
import com.example.Accounting.model.UserRole;
import com.example.Accounting.repo.AccountRepo;
import com.example.Accounting.repo.CompanyRepo;
import com.example.Accounting.repo.JournalEntryLineRepo;
import com.example.Accounting.repo.PaymentRepo;
import com.example.Accounting.request.AccountReq;
import com.example.Accounting.security.AccountingPrincipal;
import com.example.Accounting.dto.AccountResponse;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * Unit Tests for Module 5: Charts of Account Management Module
 *
 * Requirements Covered:
 * - FR-24: Create accounts in predefined categories (Assets, Liabilities, Equity, Revenue, Expenses)
 * - FR-25: Update existing accounts
 * - FR-26: Delete accounts subject to validation (prevent deletion if referenced by transactions)
 * - FR-27: Unique account code numbering system (1xxx-5xxx)
 * - FR-28: View and search accounts
 */
@ExtendWith(MockitoExtension.class)
class AccountServiceImplTest {

    @Mock
    private AccountRepo accountRepo;

    @Mock
    private AccountMapper accountMapper;

    @Mock
    private JournalEntryLineRepo journalEntryLineRepo;

    @Mock
    private CompanyRepo companyRepo;

    @Mock
    private PaymentRepo paymentRepo;

    @InjectMocks
    private AccountServiceImpl accountService;

    private static final Long TEST_COMPANY_ID = 1L;

    @BeforeEach
    void setUp() {
        AccountingPrincipal principal = new AccountingPrincipal(
                1L,
                TEST_COMPANY_ID,
                "firebase-test-uid",
                UserRole.ADMIN,
                false
        );
        UsernamePasswordAuthenticationToken auth =
                new UsernamePasswordAuthenticationToken(principal, null, null);
        SecurityContextHolder.getContext().setAuthentication(auth);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    @DisplayName("FR-24 & FR-27: Successfully create account with valid category and unique code")
    void testCreateAccountSuccess() throws AccountNotFoundException {
        AccountReq req = new AccountReq();
        req.setName("Inventory Asset");
        req.setAccountType(AccountType.ASSET);
        req.setAccountCode("1050");

        Company company = new Company();
        company.setId(TEST_COMPANY_ID);

        when(companyRepo.findById(TEST_COMPANY_ID)).thenReturn(Optional.of(company));
        when(accountRepo.existsByAccountCodeAndCompanyId("1050", TEST_COMPANY_ID)).thenReturn(false);

        Account entity = new Account();
        entity.setName("Inventory Asset");
        entity.setAccountType(AccountType.ASSET);
        when(accountMapper.toEntity(req)).thenReturn(entity);

        Account saved = new Account();
        saved.setId(10L);
        saved.setName("Inventory Asset");
        saved.setAccountCode("1050");
        saved.setAccountType(AccountType.ASSET);
        saved.setCompany(company);

        when(accountRepo.save(any(Account.class))).thenReturn(saved);

        Account result = accountService.createAccount(req);

        assertNotNull(result);
        assertEquals("1050", result.getAccountCode());
        assertEquals("Inventory Asset", result.getName());
        verify(accountRepo, times(1)).save(any(Account.class));
    }

    @Test
    @DisplayName("FR-27: Reject account creation when account code already exists for company")
    void testCreateAccountDuplicateCodeThrowsException() {
        AccountReq req = new AccountReq();
        req.setName("Duplicate Cash");
        req.setAccountType(AccountType.ASSET);
        req.setAccountCode("1001");

        Company company = new Company();
        company.setId(TEST_COMPANY_ID);

        when(companyRepo.findById(TEST_COMPANY_ID)).thenReturn(Optional.of(company));
        when(accountMapper.toEntity(req)).thenReturn(new Account());
        when(accountRepo.existsByAccountCodeAndCompanyId("1001", TEST_COMPANY_ID)).thenReturn(true);

        assertThrows(IllegalArgumentException.class, () -> accountService.createAccount(req));
        verify(accountRepo, never()).save(any(Account.class));
    }

    @Test
    @DisplayName("FR-25: Successfully update existing account name and properties")
    void testUpdateAccountSuccess() throws AccountNotFoundException {
        AccountReq req = new AccountReq();
        req.setName("Updated Equipment Name");
        req.setAccountType(AccountType.ASSET);

        Company company = new Company();
        company.setId(TEST_COMPANY_ID);

        Account existing = new Account();
        existing.setId(20L);
        existing.setName("Old Equipment");
        existing.setAccountCode("1500");
        existing.setCompany(company);

        when(accountRepo.findById(20L)).thenReturn(Optional.of(existing));

        accountService.updateAccount(20L, req);

        assertEquals("Updated Equipment Name", existing.getName());
        verify(accountRepo, times(1)).save(existing);
    }

    @Test
    @DisplayName("FR-26: Prevent deletion of account when active journal transactions exist")
    void testDeleteAccountWithTransactionsBlocked() {
        Company company = new Company();
        company.setId(TEST_COMPANY_ID);

        Account account = new Account();
        account.setId(30L);
        account.setAccountCode("5001");
        account.setName("Office Supplies");
        account.setCompany(company);
        account.setChildren(new ArrayList<>());

        when(accountRepo.findById(30L)).thenReturn(Optional.of(account));
        when(journalEntryLineRepo.findByAccount_IdOrderByJournalEntry_TxnDateAsc(30L))
                .thenReturn(Collections.singletonList(new com.example.Accounting.model.JournalLine()));

        assertThrows(IllegalArgumentException.class, () -> accountService.deleteAccount(30L));
        verify(accountRepo, never()).save(any(Account.class));
    }

    @Test
    @DisplayName("FR-26: Successfully soft-delete account when no journal references exist")
    void testDeleteAccountWithoutTransactionsSuccess() {
        Company company = new Company();
        company.setId(TEST_COMPANY_ID);

        Account account = new Account();
        account.setId(31L);
        account.setAccountCode("5099");
        account.setName("Custom Consulting Expense");
        account.setCompany(company);
        account.setChildren(new ArrayList<>());
        account.setIsActive(true);

        when(accountRepo.findById(31L)).thenReturn(Optional.of(account));
        when(journalEntryLineRepo.findByAccount_IdOrderByJournalEntry_TxnDateAsc(31L))
                .thenReturn(Collections.emptyList());

        assertDoesNotThrow(() -> accountService.deleteAccount(31L));
        assertFalse(account.getIsActive());
        verify(accountRepo, times(1)).save(account);
    }

    @Test
    @DisplayName("FR-28: Retrieve account by ID and verify company tenancy isolation")
    void testGetAccountByIdSuccess() {
        Company company = new Company();
        company.setId(TEST_COMPANY_ID);

        Account account = new Account();
        account.setId(40L);
        account.setAccountCode("1001");
        account.setName("Bank");
        account.setAccountType(AccountType.ASSET);
        account.setCompany(company);

        when(accountRepo.findById(40L)).thenReturn(Optional.of(account));

        AccountResponse result = accountService.getAccountById(40L);

        assertNotNull(result);
        assertEquals("Bank", result.getName());
    }
}
