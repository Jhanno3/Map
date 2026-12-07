from django.utils.cache import patch_cache_control
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from trips.services.risk_rules_service import RiskRulesService


class RiskRulesController(APIView):
    """`GET /risk-rules`: thresholds, load rules and level colors for the UI legend."""

    service = RiskRulesService()

    def get(self, request: Request) -> Response:
        response = Response(self.service.get_rules().to_dict())
        # The rules only change with a deploy.
        patch_cache_control(response, public=True, max_age=3600)
        return response
