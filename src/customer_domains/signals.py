"""Sent with `domain`: the row of your model."""

from django.dispatch import Signal

# The domain leads to you and its owner proved it. A good moment for an email to the customer.
domain_connected = Signal()
# A connected domain stopped leading to you. It is still served, until RELEASE_AFTER.
domain_failing = Signal()
# The domain is no longer served.
domain_released = Signal()
