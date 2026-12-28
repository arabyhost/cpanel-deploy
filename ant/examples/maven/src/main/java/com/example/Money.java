package com.example;

/** An amount in the smallest unit of its currency. */
public final class Money {

    private final long amount;

    /**
     * Makes an amount.
     *
     * @param amount in piastres, cents or halalas
     */
    public Money(long amount) {
        this.amount = amount;
    }

    /**
     * Adds another amount.
     *
     * @param other the amount to add
     * @return the sum
     */
    public Money plus(Money other) {
        return new Money(amount + other.amount);
    }
}
