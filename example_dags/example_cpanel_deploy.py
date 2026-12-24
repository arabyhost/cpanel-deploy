"""Write a small report every morning and publish it on a cPanel hosting account."""

import pathlib
from datetime import datetime

from airflow_provider_cpanel_deploy.operator import CpanelDeployOperator

try:
    from airflow.sdk import dag, task
except ImportError:  # Airflow 2
    from airflow.decorators import dag, task


@dag(schedule="0 6 * * *", start_date=datetime(2026, 1, 1), catchup=False)
def example_cpanel_deploy():
    @task
    def write_report(ds=None) -> str:
        folder = pathlib.Path("/tmp/sales-report") / ds
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "index.html").write_text(f"<h1>Sales of {ds}</h1>")
        return str(folder)

    CpanelDeployOperator(
        task_id="publish",
        source=write_report(),
        target="public_html/reports/{{ ds }}",
    )


example_cpanel_deploy()
