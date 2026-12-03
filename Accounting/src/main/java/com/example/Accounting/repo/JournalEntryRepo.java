package com.example.Accounting.repo;

import com.example.Accounting.model.JournalEntry;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface JournalEntryRepo extends JpaRepository<JournalEntry, Long> {

    Optional<JournalEntry> findByDocNumberAndCompanyId(String id, Long companyId);

    List<JournalEntry> findAllByDocNumberAndCompanyId(String docNumber, Long companyId);
}
