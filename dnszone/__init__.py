"""Reads a DNS zone file and finds what will not work. Needs nothing but Python, and asks nobody."""
from .checks import check
from .parser import Problem, Record, parse

__all__ = ["check", "parse", "Problem", "Record"]
