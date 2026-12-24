"""The same classes under Airflow 2 and Airflow 3."""

try:
    from airflow.sdk import BaseHook, BaseOperator
except ImportError:
    from airflow.hooks.base import BaseHook
    from airflow.models import BaseOperator

__all__ = ["BaseHook", "BaseOperator"]
