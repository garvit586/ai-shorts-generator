"""
pipeline/errors.py

Errors that retrying cannot fix (bad input, missing config, content blocked).
The worker fails these jobs immediately instead of re-queueing them, so a
user's API credits aren't spent repeating a job that will fail the same way.
"""


class PermanentError(Exception):
    """A job failure where retrying the same job cannot succeed."""
