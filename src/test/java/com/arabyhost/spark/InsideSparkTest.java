package com.arabyhost.spark;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;
import org.apache.spark.sql.Dataset;
import org.apache.spark.sql.Encoders;
import org.apache.spark.sql.Row;
import org.apache.spark.sql.SparkSession;
import org.apache.spark.sql.types.DataTypes;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/** The functions as somebody calls them: from SQL, in a session that knows nothing but the name of the catalog. */
class InsideSparkTest {
    private static SparkSession spark;

    @BeforeAll
    static void start() {
        spark = SparkSession.builder().master("local[2]").appName("spark-domain-names")
            .config("spark.sql.catalog.names", "com.arabyhost.spark.DomainNamesCatalog")
            .config("spark.sql.shuffle.partitions", "2")
            .config("spark.ui.enabled", "false")
            .getOrCreate();
        List<String> links = Arrays.asList("https://www.Example.co.uk/a", "sales@example.co.uk", "https://arabyhost.github.io/",
            "https://متجر.مثال.مصر/عن-الشركة", "nothing here", null);
        spark.createDataset(links, Encoders.STRING()).toDF("link").createOrReplaceTempView("visits");
    }

    @AfterAll
    static void stop() {
        spark.stop();
    }

    @Test
    void groupsVisitsByDomain() {
        assertEquals(Arrays.asList("[null,2]", "[arabyhost.github.io,1]", "[example.co.uk,2]", "[مثال.مصر,1]"),
            rows("SELECT names.registrable_domain(link) AS domain, count(*) FROM visits GROUP BY 1 ORDER BY 1"));
    }

    @Test
    void everyFunctionAnswers() {
        assertEquals(Arrays.asList("[example.co.uk,example.co.uk,github.io,co.uk,xn--mgbh0fb.com,مثال.com,\" \" is not allowed in a name,SA]"),
            rows("SELECT names.domain_from('http://www.example.co.uk/'), names.registrable_domain('a.b.example.co.uk'), "
                + "names.registry_domain('arabyhost.github.io'), names.public_suffix('example.co.uk'), names.domain_ascii('مثال.com'), "
                + "names.domain_unicode('xn--mgbh0fb.com'), names.domain_problem('my shop.com'), names.domain_arab_country('مثال.السعودية')"));
    }

    /** With and without the code that Apache Spark generates, and on a table that is too big for one step. */
    @Test
    void givesTheSameAnswersInEveryWayOfRunning() {
        String sql = "SELECT count(DISTINCT names.registrable_domain(concat('https://www.shop', id % 1000, '.example.com.eg/', id))), "
            + "count(DISTINCT names.domain_from(concat('https://www.shop', id % 1000, '.example.com.eg/', id))) FROM range(0, 50000, 1, 4)";
        for (String generated : new String[] {"true", "false"}) {
            spark.conf().set("spark.sql.codegen.wholeStage", generated);
            spark.conf().set("spark.sql.codegen.factoryMode", generated.equals("true") ? "CODEGEN_ONLY" : "NO_CODEGEN");
            assertEquals(Arrays.asList("[1,1000]"), rows(sql), "generated code: " + generated);
        }
        spark.conf().unset("spark.sql.codegen.wholeStage");
        spark.conf().unset("spark.sql.codegen.factoryMode");
    }

    @Test
    void takesAColumnThatIsEmpty() {
        assertEquals(Arrays.asList("[null]"), rows("SELECT names.registrable_domain(NULL)"));
        assertEquals(Arrays.asList("[null]"), rows("SELECT names.registrable_domain(CAST(NULL AS STRING))"));
    }

    @Test
    void refusesWhatItCannotRead() {
        assertThrows(Exception.class, () -> rows("SELECT names.registrable_domain(5)"));
        assertThrows(Exception.class, () -> rows("SELECT names.registrable_domain('a.com', 'b.com')"));
        assertThrows(Exception.class, () -> rows("SELECT names.no_such_function('a.com')"));
        assertThrows(Exception.class, () -> rows("SELECT names.other.registrable_domain('a.com')"));
    }

    @Test
    void showsItsFunctions() {
        List<String> shown = rows("SHOW USER FUNCTIONS IN names");
        for (Rule rule : Rule.values()) {
            assertTrue(shown.stream().anyMatch(row -> row.contains(rule.sqlName())), rule.sqlName() + " in " + shown);
        }
    }

    @Test
    void worksAsAFunctionOfTheSession() {
        spark.udf().registerJava("registrable_domain", "com.arabyhost.spark.udf.RegistrableDomain", DataTypes.StringType);
        assertEquals(Arrays.asList("[example.com.eg]"), rows("SELECT registrable_domain('https://www.example.com.eg/')"));
    }

    private static List<String> rows(String sql) {
        Dataset<Row> answer = spark.sql(sql);
        return answer.collectAsList().stream().map(Row::toString).collect(Collectors.toList());
    }
}
