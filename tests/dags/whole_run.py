"""A task that writes a report, and one that publishes it. test_a_whole_run runs it."""

import os
import pathlib
from datetime import datetime

from airflow_provider_cpanel_deploy.operator import CpanelDeployOperator

try:
    from airflow.sdk import DAG
except ImportError:
    from airflow import DAG
try:
    from airflow.providers.standard.operators.python import PythonOperator
except ImportError:
    from airflow.operators.python import PythonOperator

FOLDER = os.environ.get("WHOLE_RUN_FOLDER", "/tmp/whole-run")


def write():
    pathlib.Path(FOLDER).mkdir(parents=True, exist_ok=True)
    (pathlib.Path(FOLDER) / "index.html").write_text("<h1>Sales</h1>")


with DAG("whole_run", start_date=datetime(2026, 1, 1), schedule=None, catchup=False) as dag:
    PythonOperator(task_id="write", python_callable=write) >> CpanelDeployOperator(
        task_id="publish", source=FOLDER, target="public_html/reports/{{ dag.dag_id }}"
    )
