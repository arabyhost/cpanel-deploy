package com.arabyhost.spark.udf;

import com.arabyhost.spark.DomainNames;
import org.apache.spark.sql.api.java.UDF1;

/** public_suffix, for spark.udf.registerJavaFunction. */
public final class PublicSuffix implements UDF1<String, String> {
    private static final long serialVersionUID = 1L;

    @Override
    public String call(String text) {
        return DomainNames.suffix(text);
    }
}
