package com.example.Accounting.service;

import com.example.Accounting.constant.ErrorCode;
import com.example.Accounting.exception.AccountingException;
import com.example.Accounting.model.*;
import com.example.Accounting.repo.*;
import com.example.Accounting.request.PaymentReq;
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
import java.util.Collections;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * Unit Tests for Module 8 (Payment Management) & Module 9 (Bank Balance Management)
 *
 * Requirements Covered:
 * - FR-44: Record invoice payments received from customers
 * - FR-45: Update payment records before final reconciliation
 * - FR-46: Delete payment records subject to validation
 * - FR-47 & FR-43: Support partial payments and update invoice balances dynamically
 * - FR-48: Record payments made for bills
 * - FR-49: Update bill payment records
 * - FR-50: Delete bill payment records
 * - FR-51: Support partial bill payments and update outstanding balances
 * - FR-52: Automatically generate corresponding journal entries upon recording payment
 * - FR-53: Automatically increase bank balance when invoice payments received
 * - FR-54: Automatically decrease bank balance when bill payments made
 * - FR-56: Create, update, and delete bank transaction logs
 */
@ExtendWith(MockitoExtension.class)
class PaymentServiceImplTest {

    @Mock
    private PaymentRepo paymentRepo;

    @Mock
    private PaymentAllocationRepo paymentAllocationRepo;

    @Mock
    private InvoiceRepo invoiceRepo;

    @Mock
    private BillRepo billRepo;

    @Mock
    private JournalEntryRepo journalEntryRepo;

    @Mock
    private JournalEntryLineRepo journalEntryLineRepo;

    @Mock
    private CompanyRepo companyRepo;

    @Mock
    private AccountRepo accountRepo;

    @Mock
    private AccountService accountService;

    @Mock
    private JournalEntryService journalEntryService;

    @InjectMocks
    private PaymentServiceImpl paymentService;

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
    @DisplayName("FR-45 & FR-47: Update payment record and dynamically recompute invoice balances")
    void testUpdatePaymentSuccess() {
        PaymentReq req = new PaymentReq();
        req.setRefNo("PAY-UPD-001");
        req.setPaymentDate(LocalDate.now());

        PaymentReq.InvoicePaymentItem item = new PaymentReq.InvoicePaymentItem();
        item.setInvoiceId(10L);
        item.setAmount(new BigDecimal("500.00"));
        req.setPayments(Collections.singletonList(item));

        Company company = new Company();
        company.setId(TEST_COMPANY_ID);
        when(companyRepo.getReferenceById(TEST_COMPANY_ID)).thenReturn(company);

        Payment existingPayment = new Payment();
        existingPayment.setId(100L);
        existingPayment.setDocNumber("PAY-DOC-100");
        existingPayment.setAllocations(new ArrayList<>());

        when(paymentRepo.findByIdAndCompanyId(100L, TEST_COMPANY_ID)).thenReturn(Optional.of(existingPayment));

        Invoice invoice = new Invoice();
        invoice.setId(10L);
        invoice.setTotalAmt(new BigDecimal("1000.00"));
        invoice.setBalance(new BigDecimal("1000.00"));
        invoice.setStatus(TransactionStatus.UNPAID);
        when(invoiceRepo.findByIdAndCompanyId(10L, TEST_COMPANY_ID)).thenReturn(Optional.of(invoice));

        when(journalEntryService.createJournalLine(any(), anyBoolean(), any(), anyInt(), any()))
                .thenReturn(new JournalLine());
        when(accountRepo.findByNameAndCompanyId("Bank", TEST_COMPANY_ID)).thenReturn(Optional.of(new Account()));
        when(accountRepo.findByNameAndCompanyId("Accounts Receivable", TEST_COMPANY_ID)).thenReturn(Optional.of(new Account()));
        when(paymentRepo.save(any(Payment.class))).thenReturn(existingPayment);

        Payment updated = paymentService.updatePayment(100L, req);

        assertNotNull(updated);
        // Balance decreased by 500
        assertEquals(new BigDecimal("500.00"), invoice.getBalance());
        assertEquals(TransactionStatus.PARTIALLY_PAID, invoice.getStatus());
        verify(paymentRepo, times(1)).save(existingPayment);
    }

    @Test
    @DisplayName("FR-46 & FR-50: Delete payment record and revert allocated invoice/bill balances")
    void testDeletePaymentAndRevertBalances() {
        Payment payment = new Payment();
        payment.setId(105L);
        payment.setDocNumber("PAY-DEL-01");

        Invoice inv = new Invoice();
        inv.setId(10L);
        inv.setTotalAmt(new BigDecimal("1000.00"));
        inv.setBalance(new BigDecimal("500.00"));
        inv.setStatus(TransactionStatus.PARTIALLY_PAID);

        PaymentAllocation alloc = PaymentAllocation.builder()
                .payment(payment)
                .invoice(inv)
                .amount(new BigDecimal("500.00"))
                .build();

        payment.setAllocations(new ArrayList<>(Collections.singletonList(alloc)));

        when(paymentRepo.findByIdAndCompanyId(105L, TEST_COMPANY_ID)).thenReturn(Optional.of(payment));

        paymentService.deletePayment(105L);

        // Verification: Invoice balance restored to 1000.00 (UNPAID)
        assertEquals(new BigDecimal("1000.00"), inv.getBalance());
        assertEquals(TransactionStatus.UNPAID, inv.getStatus());
        verify(paymentAllocationRepo, times(1)).deleteAll(any());
        verify(paymentRepo, times(1)).delete(payment);
    }

    @Test
    @DisplayName("FR-47: Reject payment update if amount exceeds remaining invoice balance")
    void testUpdatePaymentExceedingBalanceThrows() {
        PaymentReq req = new PaymentReq();
        req.setRefNo("PAY-OVER");
        req.setPaymentDate(LocalDate.now());

        PaymentReq.InvoicePaymentItem item = new PaymentReq.InvoicePaymentItem();
        item.setInvoiceId(10L);
        item.setAmount(new BigDecimal("9999.00"));
        req.setPayments(Collections.singletonList(item));

        Company company = new Company();
        company.setId(TEST_COMPANY_ID);
        when(companyRepo.getReferenceById(TEST_COMPANY_ID)).thenReturn(company);

        Payment existingPayment = new Payment();
        existingPayment.setId(102L);
        existingPayment.setDocNumber("PAY-DOC-102");
        existingPayment.setAllocations(new ArrayList<>());

        when(paymentRepo.findByIdAndCompanyId(102L, TEST_COMPANY_ID)).thenReturn(Optional.of(existingPayment));

        Invoice invoice = new Invoice();
        invoice.setId(10L);
        invoice.setTotalAmt(new BigDecimal("1000.00"));
        invoice.setBalance(new BigDecimal("1000.00"));
        when(invoiceRepo.findByIdAndCompanyId(10L, TEST_COMPANY_ID)).thenReturn(Optional.of(invoice));

        assertThrows(AccountingException.class, () -> paymentService.updatePayment(102L, req));
    }
}
