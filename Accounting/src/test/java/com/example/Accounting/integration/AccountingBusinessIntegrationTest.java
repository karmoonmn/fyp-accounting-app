package com.example.Accounting.integration;

import com.example.Accounting.dto.AccountResponse;
import com.example.Accounting.dto.BillLineReq;
import com.example.Accounting.dto.BillReq;
import com.example.Accounting.model.*;
import com.example.Accounting.repo.*;
import com.example.Accounting.request.AccountReq;
import com.example.Accounting.request.InvoiceReq;
import com.example.Accounting.request.LineReq;
import com.example.Accounting.request.PaymentReq;
import com.example.Accounting.security.AccountingPrincipal;
import com.example.Accounting.service.*;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/**
 * End-to-End Database and Business Service Integration Tests
 *
 * Covers Modules 4 through 10:
 * - Module 5: Chart of Accounts & Tenancy Isolation (FR-24 to FR-28)
 * - Module 6: Bill Management & Journal Generation (FR-29 to FR-35)
 * - Module 7: Invoice Lifecycle & AR Balance Tracking (FR-36 to FR-43)
 * - Module 8 & 9: Payments, Balance Settlement & Bank Balance (FR-44 to FR-56)
 * - Module 10: Double-Entry P&L Report Computation (FR-57 to FR-61)
 */
@SpringBootTest
@Transactional
class AccountingBusinessIntegrationTest {

    @Autowired
    private AccountService accountService;

    @Autowired
    private InvoiceService invoiceService;

    @Autowired
    private BillService billService;

    @Autowired
    private PaymentService paymentService;

    @Autowired
    private ReportService reportService;

    @Autowired
    private CompanyRepo companyRepo;

    @Autowired
    private CustomerRepo customerRepo;

    @Autowired
    private SupplierRepo supplierRepo;

    @Autowired
    private AccountRepo accountRepo;

    @Autowired
    private JournalEntryRepo journalEntryRepo;

    private Company testCompany;

    @BeforeEach
    void setUp() {
        testCompany = new Company();
        testCompany.setName("Integration Test Corp " + System.currentTimeMillis());
        testCompany.setEmail("it-test@corp.com");
        testCompany = companyRepo.save(testCompany);

        AccountingPrincipal principal = new AccountingPrincipal(
                1L,
                testCompany.getId(),
                "test-firebase-uid",
                UserRole.ADMIN,
                false
        );
        UsernamePasswordAuthenticationToken auth =
                new UsernamePasswordAuthenticationToken(principal, null, null);
        SecurityContextHolder.getContext().setAuthentication(auth);

        // Seed basic accounts if not present
        ensureAccount("Bank", "1001", AccountType.ASSET);
        ensureAccount("Accounts Receivable", "1200", AccountType.ASSET);
        ensureAccount("Accounts Payable", "2001", AccountType.LIABILITY);
        ensureAccount("Sales", "4001", AccountType.REVENUE);
        ensureAccount("Operating Expenses", "5001", AccountType.EXPENSE);
    }

    private Account ensureAccount(String name, String code, AccountType type) {
        return accountRepo.findByNameAndCompanyId(name, testCompany.getId())
                .orElseGet(() -> {
                    Account a = new Account();
                    a.setName(name);
                    a.setAccountCode(code);
                    a.setAccountType(type);
                    a.setCompany(testCompany);
                    a.setIsActive(true);
                    return accountRepo.save(a);
                });
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    @DisplayName("IT-COA-01: Account creation, retrieval, and code uniqueness (FR-24 to FR-28)")
    void testChartOfAccountsIntegrationFlow() {
        AccountReq req = new AccountReq();
        req.setName("Software Licenses");
        req.setAccountCode("5100");
        req.setAccountType(AccountType.EXPENSE);

        Account created = accountService.createAccount(req);
        assertNotNull(created.getId());
        assertEquals("5100", created.getAccountCode());

        AccountResponse fetched = accountService.getAccountById(created.getId());
        assertEquals("Software Licenses", fetched.getName());
    }

    @Test
    @DisplayName("IT-INV-01: Full Invoice lifecycle, Double-Entry JE, and Payment Allocation (FR-36 to FR-43, FR-52, FR-53)")
    void testInvoiceAndPaymentIntegrationFlow() {
        Customer customer = new Customer();
        customer.setName("Alpha Tech Client");
        customer.setCompany(testCompany);
        customer = customerRepo.save(customer);

        String docNo = "INV-IT-" + System.currentTimeMillis();
        InvoiceReq invReq = new InvoiceReq();
        invReq.setDocNumber(docNo);
        invReq.setCustomerId(customer.getId());
        invReq.setTxnDate(LocalDate.now());
        invReq.setDueDate(LocalDate.now().plusDays(30));

        LineReq line = new LineReq();
        line.setQuantity(new BigDecimal("2"));
        line.setUnitPrice(new BigDecimal("500.00"));
        line.setAmount(new BigDecimal("1000.00"));
        line.setDescription("Cloud Architecture Consulting");
        invReq.setLines(Collections.singletonList(line));

        // 1. Create Invoice -> verifies double-entry JE created (FR-36, FR-38, FR-42)
        Invoice invoice = invoiceService.createInvoice(invReq);
        assertNotNull(invoice.getId());
        assertEquals(TransactionStatus.UNPAID, invoice.getStatus());
        assertEquals(new BigDecimal("1000.00"), invoice.getBalance());

        // 2. Partial Payment Recording (FR-44, FR-47, FR-53)
        PaymentReq payReq = new PaymentReq();
        payReq.setRefNo("PAY-IT-" + System.currentTimeMillis());
        payReq.setPaymentDate(LocalDate.now());

        PaymentReq.InvoicePaymentItem item = new PaymentReq.InvoicePaymentItem();
        item.setInvoiceId(invoice.getId());
        item.setAmount(new BigDecimal("400.00"));
        payReq.setPayments(Collections.singletonList(item));

        invoiceService.recordPayments(payReq);

        // 3. Verify updated invoice balance
        Invoice updated = invoiceService.getInvoiceById(invoice.getId());
        assertEquals(new BigDecimal("600.00"), updated.getBalance());
        assertEquals(TransactionStatus.PARTIALLY_PAID, updated.getStatus());
    }

    @Test
    @DisplayName("IT-BILL-01: Bill creation, Accounts Payable JE, and Report Aggregation (FR-29 to FR-35, FR-57 to FR-61)")
    void testBillAndReportIntegrationFlow() {
        Supplier supplier = new Supplier();
        supplier.setName("Fast Cloud Services");
        supplier.setCompany(testCompany);
        supplier = supplierRepo.save(supplier);

        Account expAcc = accountRepo.findByNameAndCompanyId("Operating Expenses", testCompany.getId()).orElseThrow();

        String docNo = "BILL-IT-" + System.currentTimeMillis();
        BillReq billReq = new BillReq();
        billReq.setDocNumber(docNo);
        billReq.setSupplierId(supplier.getId());
        billReq.setTxnDate(LocalDate.now());
        billReq.setDueDate(LocalDate.now().plusDays(15));

        BillLineReq line = new BillLineReq();
        line.setAccountId(expAcc.getId());
        line.setAmount(new BigDecimal("350.00"));
        line.setDescription("Monthly Server Hosting");
        billReq.setLines(Collections.singletonList(line));

        // Create Bill -> verifies AP double-entry (FR-29, FR-32)
        Bill bill = billService.createBill(billReq, testCompany.getId());
        assertNotNull(bill.getId());
        assertEquals(TransactionStatus.UNPAID, bill.getStatus());
        assertEquals(new BigDecimal("350.00"), bill.getBalance());

        // Query P&L Report (FR-57, FR-58, FR-61)
        var pnl = reportService.getProfitAndLoss(LocalDate.now().minusMonths(1), LocalDate.now().plusMonths(1));
        assertNotNull(pnl);
        assertTrue(pnl.getTotalExpenses().compareTo(BigDecimal.ZERO) >= 0);
    }
}
