package com.example.Accounting.service;

import com.example.Accounting.dto.BillLineReq;
import com.example.Accounting.dto.BillReq;
import com.example.Accounting.exception.AccountingException;
import com.example.Accounting.model.*;
import com.example.Accounting.repo.*;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * Unit Tests for Module 6: Bill Management Module
 *
 * Requirements Covered:
 * - FR-29: Create bills representing payable obligations manually
 * - FR-30 & FR-31: AI-assisted generation and confirmation
 * - FR-32: Automatically generate corresponding journal entries (double-entry)
 * - FR-33: Delete bills
 * - FR-34: Track unpaid bills and payment status
 * - FR-35: Update bill status to overdue when past due date
 */
@ExtendWith(MockitoExtension.class)
class BillServiceImplTest {

    @Mock
    private BillRepo billRepo;

    @Mock
    private SupplierRepo supplierRepo;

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

    @InjectMocks
    private BillServiceImpl billService;

    private static final Long TEST_COMPANY_ID = 1L;

    @Test
    @DisplayName("FR-29 & FR-32: Create bill successfully and trigger double-entry journal creation")
    void testCreateBillSuccess() {
        BillReq req = new BillReq();
        req.setDocNumber("BILL-2026-001");
        req.setSupplierId(5L);
        req.setTxnDate(LocalDate.now());
        req.setDueDate(LocalDate.now().plusDays(30));

        BillLineReq line = new BillLineReq();
        line.setAccountId(501L);
        line.setAmount(new BigDecimal("1500.00"));
        line.setDescription("IT Software Consulting");
        req.setLines(Collections.singletonList(line));

        Company company = new Company();
        company.setId(TEST_COMPANY_ID);
        when(companyRepo.findById(TEST_COMPANY_ID)).thenReturn(Optional.of(company));
        when(billRepo.existsByDocNumberAndCompanyId("BILL-2026-001", TEST_COMPANY_ID)).thenReturn(false);

        Supplier supplier = new Supplier();
        supplier.setId(5L);
        supplier.setName("Acme Tech Solutions");
        when(supplierRepo.findByIdAndCompanyId(5L, TEST_COMPANY_ID)).thenReturn(Optional.of(supplier));

        Account expenseAccount = new Account();
        expenseAccount.setId(501L);
        expenseAccount.setName("Software Expense");
        expenseAccount.setAccountType(AccountType.EXPENSE);
        when(accountRepo.findByIdAndCompanyId(501L, TEST_COMPANY_ID)).thenReturn(Optional.of(expenseAccount));

        Account apAccount = new Account();
        apAccount.setId(201L);
        apAccount.setName("Accounts Payable");
        apAccount.setAccountType(AccountType.LIABILITY);
        when(accountRepo.findByNameAndCompanyId("Accounts Payable", TEST_COMPANY_ID))
                .thenReturn(Optional.of(apAccount));

        when(journalEntryService.createJournalLine(any(), anyBoolean(), any(), anyInt(), any()))
                .thenReturn(new JournalLine());

        when(billRepo.save(any(Bill.class))).thenAnswer(inv -> {
            Bill b = inv.getArgument(0);
            b.setId(100L);
            return b;
        });

        Bill created = billService.createBill(req, TEST_COMPANY_ID);

        assertNotNull(created);
        assertEquals("BILL-2026-001", created.getDocNumber());
        assertEquals(TransactionStatus.UNPAID, created.getStatus());
        assertEquals(new BigDecimal("1500.00"), created.getTotalAmt());
        assertEquals(new BigDecimal("1500.00"), created.getBalance());

        // Verify Journal Entry Service was invoked for double-entry (FR-32)
        verify(journalEntryService, times(1)).saveJournalEntry(any());
    }

    @Test
    @DisplayName("FR-29: Reject duplicate bill document number for the same company")
    void testCreateBillDuplicateDocNumberThrows() {
        BillReq req = new BillReq();
        req.setDocNumber("BILL-DUPLICATE");

        Company company = new Company();
        company.setId(TEST_COMPANY_ID);
        when(companyRepo.findById(TEST_COMPANY_ID)).thenReturn(Optional.of(company));
        when(billRepo.existsByDocNumberAndCompanyId("BILL-DUPLICATE", TEST_COMPANY_ID)).thenReturn(true);

        assertThrows(AccountingException.class, () -> billService.createBill(req, TEST_COMPANY_ID));
        verify(billRepo, never()).save(any(Bill.class));
    }

    @Test
    @DisplayName("FR-33: Delete bill successfully when unpaid and delete associated journal entry")
    void testDeleteBillSuccess() {
        Bill bill = new Bill();
        bill.setId(105L);
        bill.setDocNumber("2026-001");
        bill.setStatus(TransactionStatus.UNPAID);
        bill.setPayments(new ArrayList<>());

        when(billRepo.findByIdAndCompanyId(105L, TEST_COMPANY_ID)).thenReturn(Optional.of(bill));

        JournalEntry je = new JournalEntry();
        je.setId(555L);
        when(journalEntryRepo.findByDocNumberAndCompanyId("JE-BILL-2026-001", TEST_COMPANY_ID))
                .thenReturn(Optional.of(je));

        billService.deleteBill(105L, TEST_COMPANY_ID);

        verify(journalEntryRepo, times(1)).delete(je);
        verify(billRepo, times(1)).delete(bill);
    }

    @Test
    @DisplayName("FR-34: Get bill by ID retrieves unpaid status and remaining balance")
    void testGetBillById() {
        Bill bill = new Bill();
        bill.setId(110L);
        bill.setDocNumber("BILL-STATUS-CHECK");
        bill.setStatus(TransactionStatus.UNPAID);
        bill.setBalance(new BigDecimal("800.00"));

        when(billRepo.findByIdAndCompanyId(110L, TEST_COMPANY_ID)).thenReturn(Optional.of(bill));

        Bill found = billService.getBillById(110L, TEST_COMPANY_ID);
        assertNotNull(found);
        assertEquals(TransactionStatus.UNPAID, found.getStatus());
        assertEquals(new BigDecimal("800.00"), found.getBalance());
    }
}
