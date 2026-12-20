package com.example.Accounting.service;

import com.example.Accounting.dto.report.AccountBalanceDto;
import com.example.Accounting.dto.report.ProfitLossResponse;
import com.example.Accounting.model.Account;
import com.example.Accounting.model.AccountType;
import com.example.Accounting.model.UserRole;
import com.example.Accounting.repo.AccountRepo;
import com.example.Accounting.repo.BillRepo;
import com.example.Accounting.repo.InvoiceRepo;
import com.example.Accounting.repo.JournalEntryLineRepo;
import com.example.Accounting.security.AccountingPrincipal;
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

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

/**
 * Unit Tests for Module 10: Financial & Report Module
 *
 * Requirements Covered:
 * - FR-57: Generate financial reports based on all transactions within a period
 * - FR-58: Support custom periods (daily, monthly, quarterly, yearly)
 * - FR-59: Double-entry consistency and balanced ledger calculations
 * - FR-60 & FR-61: Profit and Loss calculations and reporting
 */
@ExtendWith(MockitoExtension.class)
class ReportServiceImplTest {

    @Mock
    private JournalEntryLineRepo journalEntryLineRepo;

    @Mock
    private AccountRepo accountRepo;

    @Mock
    private InvoiceRepo invoiceRepo;

    @Mock
    private BillRepo billRepo;

    @Mock
    private ForecastMlClient forecastMlClient;

    @InjectMocks
    private ReportServiceImpl reportService;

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
    @DisplayName("FR-57, FR-58 & FR-61: Generate P&L report with net income calculation")
    void testGetProfitAndLossSuccess() {
        LocalDate start = LocalDate.of(2026, 1, 1);
        LocalDate end = LocalDate.of(2026, 3, 31);

        Account rev = new Account();
        rev.setId(101L);
        rev.setAccountCode("4001");
        rev.setName("Consulting Revenue");
        rev.setAccountType(AccountType.REVENUE);

        Account exp = new Account();
        exp.setId(201L);
        exp.setAccountCode("5001");
        exp.setName("Cloud Hosting Expense");
        exp.setAccountType(AccountType.EXPENSE);

        // Row format: [Account, Debit, Credit]
        List<Object[]> mockBalances = new ArrayList<>();
        // Revenue: Credit $10,000, Debit $0 -> net credit $10,000
        mockBalances.add(new Object[]{rev, BigDecimal.ZERO, new BigDecimal("10000.00")});
        // Expense: Debit $3,000, Credit $0 -> net debit $3,000
        mockBalances.add(new Object[]{exp, new BigDecimal("3000.00"), BigDecimal.ZERO});

        when(journalEntryLineRepo.getAccountBalancesForPeriod(eq(TEST_COMPANY_ID), eq(start), eq(end)))
                .thenReturn(mockBalances);

        ProfitLossResponse response = reportService.getProfitAndLoss(start, end);

        assertNotNull(response);
        assertEquals(new BigDecimal("10000.00"), response.getTotalRevenue());
        assertEquals(new BigDecimal("3000.00"), response.getTotalExpenses());
        // Net Profit = Revenue - Expense = 7000.00
        assertEquals(new BigDecimal("7000.00"), response.getNetProfit());
    }

    @Test
    @DisplayName("FR-59: Zero activity period returns zero net income without null errors")
    void testEmptyPeriodReturnsZeroBalances() {
        LocalDate start = LocalDate.of(2026, 6, 1);
        LocalDate end = LocalDate.of(2026, 6, 30);

        when(journalEntryLineRepo.getAccountBalancesForPeriod(eq(TEST_COMPANY_ID), eq(start), eq(end)))
                .thenReturn(new ArrayList<>());

        ProfitLossResponse response = reportService.getProfitAndLoss(start, end);

        assertNotNull(response);
        assertEquals(BigDecimal.ZERO, response.getTotalRevenue());
        assertEquals(BigDecimal.ZERO, response.getTotalExpenses());
        assertEquals(BigDecimal.ZERO, response.getNetProfit());
    }
}
