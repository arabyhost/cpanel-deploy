package com.arabyhost.spark;

import org.apache.spark.sql.connector.catalog.functions.BoundFunction;
import org.apache.spark.sql.connector.catalog.functions.ScalarFunction;
import org.apache.spark.sql.connector.catalog.functions.UnboundFunction;
import org.apache.spark.sql.types.DataType;
import org.apache.spark.sql.types.DataTypes;
import org.apache.spark.sql.types.NullType;
import org.apache.spark.sql.types.StringType;
import org.apache.spark.sql.types.StructType;
import org.apache.spark.unsafe.types.UTF8String;

/** One function of the catalog: a string in, a string out. */
public final class TextFunction implements UnboundFunction, ScalarFunction<UTF8String> {
    private static final long serialVersionUID = 1L;

    private final Rule rule;

    TextFunction(Rule rule) {
        this.rule = rule;
    }

    /** Apache Spark finds this method by its name and calls it from the code that it generates. */
    public UTF8String invoke(UTF8String text) {
        return text == null ? null : UTF8String.fromString(rule.apply(text.toString()));
    }

    @Override
    public BoundFunction bind(StructType input) {
        if (input.fields().length != 1) {
            throw new UnsupportedOperationException(name() + " takes one string");
        }
        DataType type = input.fields()[0].dataType();
        if (!(type instanceof StringType) && !(type instanceof NullType)) {
            throw new UnsupportedOperationException(name() + " takes a string, not " + type.simpleString());
        }
        return this;
    }

    @Override
    public DataType[] inputTypes() {
        return new DataType[] {DataTypes.StringType};
    }

    @Override
    public DataType resultType() {
        return DataTypes.StringType;
    }

    @Override
    public String name() {
        return rule.sqlName();
    }

    @Override
    public String canonicalName() {
        return "com.arabyhost.spark." + name();
    }

    @Override
    public String description() {
        return name() + "(text): " + rule.gives;
    }
}
