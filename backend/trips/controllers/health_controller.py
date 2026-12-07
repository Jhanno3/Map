from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView


class HealthController(APIView):
    """Liveness probe for the hosting platform."""

    def get(self, request: Request) -> Response:
        return Response({"status": "ok"})
