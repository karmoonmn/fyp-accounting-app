package com.example.Accounting.repo;

import com.example.Accounting.model.InvitationStatus;
import com.example.Accounting.model.UserInvitation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface UserInvitationRepo extends JpaRepository<UserInvitation, Long> {

    @Query("SELECT i FROM UserInvitation i JOIN FETCH i.company WHERE i.token = :token")
    Optional<UserInvitation> findByToken(@Param("token") String token);

    List<UserInvitation> findByCompanyIdOrderByCreatedAtDesc(Long companyId);

    boolean existsByEmailIgnoreCaseAndCompanyIdAndStatus(String email, Long companyId, InvitationStatus status);

    Optional<UserInvitation> findFirstByEmailIgnoreCaseAndCompanyIdAndStatus(
            String email, Long companyId, InvitationStatus status);
}
