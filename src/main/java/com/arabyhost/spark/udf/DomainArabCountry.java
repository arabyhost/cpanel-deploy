package com.arabyhost.spark.udf;

import com.arabyhost.spark.DomainNames;
import org.apache.spark.sql.api.java.UDF1;

/** domain_arab_country, for spark.udf.registerJavaFunction. */
public final class DomainArabCountry implements UDF1<String, String> {
    private static final long serialVersionUID = 1L;

    @Override
    public String call(String text) {
        return DomainNames.arabCountry(text);
    }
}
