"""Publish files from Apache Airflow to a cPanel hosting account, with an API token."""

__version__ = "1.0.0"


def get_provider_info() -> dict:
    """What Airflow reads through the ``apache_airflow_provider`` entry point."""
    return {
        "package-name": "airflow-provider-cpanel-deploy",
        "name": "cPanel Deploy",
        "description": "Publish a folder from a DAG to a cPanel hosting account, with an API token and no SSH.",
        "versions": [__version__],
        "integrations": [
            {
                "integration-name": "cPanel",
                "external-doc-url": "https://arabyhost.com/en/guides/publish-airflow-reports/",
                "tags": ["service"],
            }
        ],
        "hooks": [{"integration-name": "cPanel", "python-modules": ["airflow_provider_cpanel_deploy.hook"]}],
        "operators": [{"integration-name": "cPanel", "python-modules": ["airflow_provider_cpanel_deploy.operator"]}],
        "connection-types": [
            {
                "connection-type": "cpanel",
                "hook-class-name": "airflow_provider_cpanel_deploy.hook.CpanelHook",
                "hook-name": "cPanel",
                "ui-field-behaviour": {
                    "hidden-fields": ["schema"],
                    "relabeling": {"password": "API token", "login": "cPanel username"},
                    "placeholders": {"host": "server.example.com", "port": "2083"},
                },
            }
        ],
    }
