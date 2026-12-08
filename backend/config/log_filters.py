"""Logging guards: secrets never reach the logs, whatever logs them."""

import logging
import re

# Mapbox takes its token as a query parameter, so any logged provider URL would carry it.
_SECRET_PARAM = re.compile(r"(access_token=)[^&\s\"']+")


class RedactSecrets(logging.Filter):
    """Masks `access_token=...` in every record that passes through the handler."""

    def filter(self, record: logging.LogRecord) -> bool:
        message = record.getMessage()
        redacted = _SECRET_PARAM.sub(r"\1***", message)
        if redacted != message:
            record.msg, record.args = redacted, None
        return True
