"""The examples of the README in Python. Give the jar: python3 src/test/python/try_it.py target/spark-domain-names-1.0.0.jar [connect]"""
import sys

from pyspark.sql import SparkSession
from pyspark.sql.functions import count, expr

jar, connect = sys.argv[1], "connect" in sys.argv[2:]
builder = SparkSession.builder.remote("local[2]") if connect else SparkSession.builder.master("local[2]")
spark = (builder
         .config("spark.jars", jar)
         .config("spark.sql.catalog.names", "com.arabyhost.spark.DomainNamesCatalog")
         .getOrCreate())

visits = spark.createDataFrame(
    [("https://www.example.co.uk/a",), ("sales@shop.example.co.uk",), ("https://arabyhost.github.io/",), ("https://متجر.مثال.مصر/",), (None,)],
    ["link"])
domains = visits.withColumn("domain", expr("names.registrable_domain(link)")).groupBy("domain").agg(count("*").alias("visits"))
got = {row["domain"]: row["visits"] for row in domains.collect()}
assert got == {"example.co.uk": 2, "arabyhost.github.io": 1, "مثال.مصر": 1, None: 1}, got

if not connect:
    spark.udf.registerJavaFunction("registrable_domain", "com.arabyhost.spark.udf.RegistrableDomain")
    assert spark.sql("SELECT registrable_domain('https://www.example.com.eg/') AS d").first()["d"] == "example.com.eg"

domains.show()
print("Apache Spark", spark.version, "through Spark Connect" if connect else "", "gives the right answers")
spark.stop()
