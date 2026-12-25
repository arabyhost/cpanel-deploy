package com.arabyhost.spark;

import java.util.Locale;
import java.util.function.UnaryOperator;

/** The functions, under the names they have in SQL. */
enum Rule {
    DOMAIN_FROM("the domain in an address, a link or an email address", DomainNames::from),
    REGISTRABLE_DOMAIN("the domain that somebody can register: example.co.uk", DomainNames::registrable),
    REGISTRY_DOMAIN("the domain as it was bought at a registry: github.io, not arabyhost.github.io", DomainNames::registry),
    PUBLIC_SUFFIX("the ending under which domains are registered: co.uk", DomainNames::suffix),
    DOMAIN_ASCII("the name as DNS keeps it: xn--mgbh0fb.com", DomainNames::ascii),
    DOMAIN_UNICODE("the name in its own letters", DomainNames::unicode),
    DOMAIN_PROBLEM("what is wrong with a name, or NULL when nothing is", DomainNames::problem),
    DOMAIN_ARAB_COUNTRY("the Arab country whose ending the name has: SA", DomainNames::arabCountry);

    final String gives;
    private final UnaryOperator<String> answer;

    Rule(String gives, UnaryOperator<String> answer) {
        this.gives = gives;
        this.answer = answer;
    }

    String sqlName() {
        return name().toLowerCase(Locale.ROOT);
    }

    String apply(String text) {
        return answer.apply(text);
    }
}
