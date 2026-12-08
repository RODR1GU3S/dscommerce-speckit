package com.rodr1gu3s.ecommerce.repositories;

import com.rodr1gu3s.ecommerce.entities.Payment;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;

public class PaymentInsertRepositoryImpl implements PaymentInsertRepository {
    @PersistenceContext
    private EntityManager entityManager;

    @Override
    public void insert(Payment payment) {
        entityManager.persist(payment);
    }
}
