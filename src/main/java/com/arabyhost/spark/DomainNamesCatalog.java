package com.arabyhost.spark;

import java.util.Arrays;
import java.util.Locale;
import org.apache.spark.sql.catalyst.analysis.NoSuchFunctionException;
import org.apache.spark.sql.catalyst.analysis.NoSuchNamespaceException;
import org.apache.spark.sql.connector.catalog.FunctionCatalog;
import org.apache.spark.sql.connector.catalog.Identifier;
import org.apache.spark.sql.connector.catalog.functions.UnboundFunction;
import org.apache.spark.sql.util.CaseInsensitiveStringMap;

/**
 * A catalog that holds nothing but functions. With spark.sql.catalog.names=com.arabyhost.spark.DomainNamesCatalog
 * every session can write names.registrable_domain(url).
 */
public final class DomainNamesCatalog implements FunctionCatalog {
    private String name;

    @Override
    public void initialize(String catalogName, CaseInsensitiveStringMap options) {
        name = catalogName;
    }

    @Override
    public String name() {
        return name;
    }

    @Override
    public Identifier[] listFunctions(String[] namespace) throws NoSuchNamespaceException {
        if (namespace.length > 0) {
            throw new NoSuchNamespaceException(namespace);
        }
        return Arrays.stream(Rule.values()).map(rule -> Identifier.of(namespace, rule.sqlName())).toArray(Identifier[]::new);
    }

    @Override
    public UnboundFunction loadFunction(Identifier function) throws NoSuchFunctionException {
        String wanted = function.name().toLowerCase(Locale.ROOT);
        for (Rule rule : Rule.values()) {
            if (function.namespace().length == 0 && rule.sqlName().equals(wanted)) {
                return new TextFunction(rule);
            }
        }
        throw new NoSuchFunctionException(function);
    }
}
