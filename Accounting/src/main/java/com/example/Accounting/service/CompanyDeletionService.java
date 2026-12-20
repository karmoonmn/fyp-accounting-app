package com.example.Accounting.service;

import com.example.Accounting.model.ChatThread;
import com.example.Accounting.model.Company;
import com.example.Accounting.model.User;
import com.example.Accounting.repo.ChatThreadRepo;
import com.example.Accounting.repo.CompanyRepo;
import com.example.Accounting.repo.CustomerRepo;
import com.example.Accounting.repo.SupplierRepo;
import com.example.Accounting.repo.TransactionRepo;
import com.example.Accounting.repo.UserRepo;
import com.google.firebase.auth.FirebaseAuth;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.List;

@Slf4j
@Service
@RequiredArgsConstructor
public class CompanyDeletionService {

    private final CompanyRepo companyRepo;
    private final UserRepo userRepo;
    private final TransactionRepo transactionRepo;
    private final CustomerRepo customerRepo;
    private final SupplierRepo supplierRepo;
    private final ChatThreadRepo chatThreadRepo;
    private final SupabaseService supabaseService;
    private final EntityManager entityManager;

    /**
     * Permanently deletes a company and all associated data (chat threads, transactions,
     * contacts, accounts, invitations, Firebase Auth users, DB users, and the company itself).
     */
    @Transactional
    public void deleteCompanyAndAllData(Long companyId) {
        Company company = companyRepo.findById(companyId)
                .orElseThrow(() -> new IllegalArgumentException("Company not found"));

        List<User> companyUsers = userRepo.findByCompanyId(companyId);

        // 1. Delete AI chat threads, messages, and memory for all users in the company
        for (User user : companyUsers) {
            List<ChatThread> threads = chatThreadRepo.findByUserIdOrderByUpdatedAtDesc(user.getId());
            for (ChatThread thread : threads) {
                supabaseService.deleteThreadCascade(thread.getId());
            }
        }

        // 2. Delete payment allocations, transaction lines, and journal lines
        entityManager.createQuery(
                "DELETE FROM PaymentAllocation pa WHERE pa.payment.id IN " +
                "(SELECT p.id FROM Payment p WHERE p.company.id = :companyId) " +
                "OR pa.invoice.id IN (SELECT i.id FROM Invoice i WHERE i.company.id = :companyId) " +
                "OR pa.bill.id IN (SELECT b.id FROM Bill b WHERE b.company.id = :companyId)")
                .setParameter("companyId", companyId)
                .executeUpdate();

        entityManager.createQuery(
                "DELETE FROM Line l WHERE l.transaction.id IN " +
                "(SELECT t.id FROM Transaction t WHERE t.company.id = :companyId)")
                .setParameter("companyId", companyId)
                .executeUpdate();

        entityManager.createQuery(
                "DELETE FROM JournalLine jl WHERE jl.journalEntry.id IN " +
                "(SELECT j.id FROM JournalEntry j WHERE j.company.id = :companyId)")
                .setParameter("companyId", companyId)
                .executeUpdate();

        entityManager.flush();
        entityManager.clear();

        // 3. Delete all transactions (invoices, bills, payments, journal entries)
        var transactions = transactionRepo.findAllByCompanyId(companyId);
        if (!transactions.isEmpty()) {
            transactionRepo.deleteAll(transactions);
            entityManager.flush();
        }

        // 4. Delete customers and suppliers (Person subclasses)
        var customers = customerRepo.findAllByCompanyId(companyId);
        if (!customers.isEmpty()) {
            customerRepo.deleteAll(customers);
        }
        var suppliers = supplierRepo.findAllByCompanyId(companyId);
        if (!suppliers.isEmpty()) {
            supplierRepo.deleteAll(suppliers);
        }

        // 5. Clear self-referencing parent links on accounts, then delete accounts
        entityManager.createQuery("UPDATE Account a SET a.parent = null WHERE a.company.id = :companyId")
                .setParameter("companyId", companyId)
                .executeUpdate();
        entityManager.flush();

        entityManager.createQuery("DELETE FROM Account a WHERE a.company.id = :companyId")
                .setParameter("companyId", companyId)
                .executeUpdate();

        // 6. Delete pending/accepted/revoked invitations
        entityManager.createQuery("DELETE FROM UserInvitation ui WHERE ui.company.id = :companyId")
                .setParameter("companyId", companyId)
                .executeUpdate();

        // 7. Delete users from DB and Firebase Auth
        entityManager.createQuery("DELETE FROM User u WHERE u.company.id = :companyId")
                .setParameter("companyId", companyId)
                .executeUpdate();

        // 8. Delete the company record itself
        entityManager.createQuery("DELETE FROM Company c WHERE c.id = :companyId")
                .setParameter("companyId", companyId)
                .executeUpdate();

        // 9. Delete Firebase Auth accounts last (outside DB rollback concern; log failures)
        for (User user : companyUsers) {
            if (StringUtils.hasText(user.getFirebaseUid())) {
                try {
                    FirebaseAuth.getInstance().deleteUser(user.getFirebaseUid());
                } catch (Exception e) {
                    log.warn("Failed to delete Firebase user {} for company {}: {}",
                            user.getFirebaseUid(), companyId, e.getMessage());
                }
            }
        }
    }
}
