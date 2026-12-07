from django.utils.cache import patch_cache_control
from rest_framework.request import Request
from rest_framework.response import Response

from trips.controllers.base import ServiceController


class RiskRulesController(ServiceController):
    """`GET /risk-rules`: thresholds, load rules and level colors for the UI legend."""

    def get(self, request: Request) -> Response:
        response = Response(self.app.risk_rules.get_rules().to_dict())
        # The rules only change with a deploy.
        patch_cache_control(response, public=True, max_age=3600)
        return response
