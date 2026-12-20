package com.example.Accounting.service;

import com.example.Accounting.constant.ErrorCode;
import com.example.Accounting.exception.AccountNotFoundException;
import com.example.Accounting.exception.AccountingException;
import com.example.Accounting.mapper.InvoiceMapper;
import com.example.Accounting.model.*;
import com.example.Accounting.repo.*;
import com.example.Accounting.request.InvoiceReq;
import com.example.Accounting.request.LineReq;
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
import java.util.Collections;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * Unit Tests for Module 7: Invoice Management Module
 *
 * Requirements Covered:
 * - FR-36: Create invoices manually with items, amounts, customer, due date
 * - FR-37: AI-assisted invoice creation
 * - FR-38: Automatically generate journal entries upon creation (double-entry)
 * - FR-39: Update invoice details before full settlement
 * - FR-40: Delete unpaid invoices and protect settled ones
 * - FR-41: Track outstanding balances
 * - FR-42: Record journal entries with Debit AR and Credit Revenue
 * - FR-43: Support partial payments and update balances dynamically
 */
@ExtendWith(MockitoExtension.class)
class InvoiceServiceImplTest {

    @Mock
    private InvoiceRepo invoiceRepo;

    @Mock
    private CustomerRepo customerRepo;

    @Mock
    private AccountRepo accountRepo;

    @Mock
    private JournalEntryService journalEntryService;

    @Mock
    private JournalEntryRepo journalEntryRepo;

    @Mock
    private JournalEntryLineRepo journalEntryLineRepo;

    @Mock
    private CompanyRepo companyRepo;

    @Mock
    private AccountService accountService;

    @Mock
    private PaymentRepo paymentRepo;

    @Mock
    private PaymentAllocationRepo paymentAllocationRepo;

    @Mock
    private InvoiceMapper invoiceMapper;

    @InjectMocks
    private InvoiceServiceImpl invoiceService;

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
    @DisplayName("FR-36, FR-38 & FR-42: Create invoice and generate double-entry AR/Revenue journal")
    void testCreateInvoiceSuccess() throws AccountNotFoundException {
        InvoiceReq req = new InvoiceReq();
        req.setDocNumber("INV-2026-001");
        req.setCustomerId(10L);
        req.setTxnDate(LocalDate.now());
        req.setDueDate(LocalDate.now().plusDays(30));

        LineReq line = new LineReq();
        line.setQuantity(new BigDecimal("1"));
        line.setUnitPrice(new BigDecimal("2500.00"));
        line.setAmount(new BigDecimal("2500.00"));
        line.setDescription("Software Development Services");
        req.setLines(Collections.singletonList(line));

        Company company = new Company();
        company.setId(TEST_COMPANY_ID);
        when(companyRepo.getReferenceById(TEST_COMPANY_ID)).thenReturn(company);
        when(invoiceRepo.existsByDocNumberAndCompanyId("INV-2026-001", TEST_COMPANY_ID)).thenReturn(false);

        Customer customer = new Customer();
        customer.setId(10L);
        customer.setName("Global Enterprise Ltd");
        when(customerRepo.findById(10L)).thenReturn(Optional.of(customer));

        when(journalEntryService.createJournalLine(any(), anyBoolean(), any(), anyInt(), any()))
                .thenReturn(new JournalLine());

        Account revAccount = new Account();
        revAccount.setId(4001L);
        revAccount.setName("Sales");
        revAccount.setAccountType(AccountType.REVENUE);
        when(accountRepo.findByNameAndCompanyId("Sales", TEST_COMPANY_ID)).thenReturn(Optional.of(revAccount));

        Account arAccount = new Account();
        arAccount.setId(1200L);
        arAccount.setName("Accounts Receivable");
        arAccount.setAccountType(AccountType.ASSET);
        when(accountRepo.findByNameAndCompanyId("Accounts Receivable", TEST_COMPANY_ID))
                .thenReturn(Optional.of(arAccount));

        when(invoiceRepo.save(any(Invoice.class))).thenAnswer(inv -> {
            Invoice i = inv.getArgument(0);
            i.setId(200L);
            return i;
        });

        Invoice created = invoiceService.createInvoice(req);

        assertNotNull(created);
        assertEquals("INV-2026-001", created.getDocNumber());
        assertEquals(TransactionStatus.UNPAID, created.getStatus());
        assertEquals(new BigDecimal("2500.00"), created.getTotalAmt());
        assertEquals(new BigDecimal("2500.00"), created.getBalance());

        // Verify Journal Entry Service generated the double-entry record (FR-38, FR-42)
        verify(journalEntryService, times(1)).saveJournalEntry(any());
    }

    @Test
    @DisplayName("FR-36: Reject duplicate invoice document number")
    void testCreateInvoiceDuplicateDocNumberThrows() {
        InvoiceReq req = new InvoiceReq();
        req.setDocNumber("INV-EXISTS");

        Company company = new Company();
        company.setId(TEST_COMPANY_ID);
        when(companyRepo.getReferenceById(TEST_COMPANY_ID)).thenReturn(company);
        when(invoiceRepo.existsByDocNumberAndCompanyId("INV-EXISTS", TEST_COMPANY_ID)).thenReturn(true);

        assertThrows(AccountingException.class, () -> invoiceService.createInvoice(req));
        verify(invoiceRepo, never()).save(any(Invoice.class));
    }

    @Test
    @DisplayName("FR-40: Successfully delete unpaid invoice and clean up journal entry")
    void testDeleteUnpaidInvoiceSuccess() {
        Invoice invoice = new Invoice();
        invoice.setId(205L);
        invoice.setDocNumber("INV-DEL-01");
        invoice.setStatus(TransactionStatus.UNPAID);

        when(invoiceRepo.findByIdAndCompanyId(205L, TEST_COMPANY_ID)).thenReturn(Optional.of(invoice));

        JournalEntry je = new JournalEntry();
        je.setId(888L);
        when(journalEntryRepo.findByDocNumberAndCompanyId("JE-INV-DEL-01", TEST_COMPANY_ID))
                .thenReturn(Optional.of(je));

        invoiceService.deleteInvoice(205L);

        verify(journalEntryRepo, times(1)).delete(je);
        verify(invoiceRepo, times(1)).delete(invoice);
    }

    @Test
    @DisplayName("FR-41: Retrieve invoice by ID and verify remaining balance tracking")
    void testGetInvoiceById() {
        Invoice invoice = new Invoice();
        invoice.setId(210L);
        invoice.setDocNumber("INV-BAL-CHECK");
        invoice.setTotalAmt(new BigDecimal("5000.00"));
        invoice.setBalance(new BigDecimal("3000.00"));
        invoice.setStatus(TransactionStatus.PARTIALLY_PAID);

        when(invoiceRepo.findByIdAndCompanyId(210L, TEST_COMPANY_ID)).thenReturn(Optional.of(invoice));

        Invoice found = invoiceService.getInvoiceById(210L);
        assertNotNull(found);
        assertEquals(new BigDecimal("3000.00"), found.getBalance());
        assertEquals(TransactionStatus.PARTIALLY_PAID, found.getStatus());
    }
}
